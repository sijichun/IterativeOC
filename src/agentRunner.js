class AgentRunner {
  constructor(config) {
    this.config = config;
    this.client = null;
    this.activeSessions = new Set();
    this.globalEventStream = null;
    this.debug = config.debug || false;
  }

  logDebug(...args) {
    if (this.debug) {
      console.log('[DEBUG]', ...args);
    }
  }

  buildAuthHeaders() {
    if (!this.config.password) return {};
    const credentials = Buffer.from(`${this.config.username}:${this.config.password}`).toString('base64');
    return { Authorization: `Basic ${credentials}` };
  }

  async init() {
    if (!this.client) {
      const { createOpencodeClient } = await import('@opencode-ai/sdk');
      const headers = this.buildAuthHeaders();
      this.client = createOpencodeClient({
        baseUrl: this.config.baseUrl,
        headers: Object.keys(headers).length > 0 ? headers : undefined
      });
    }
    if (this.config.autoApprove && !this.globalEventStream) {
      this.startGlobalPermissionWatcher();
    }
  }

  async startGlobalPermissionWatcher() {
    try {
      const events = await this.client.event.subscribe();
      this.globalEventStream = events;
      this.logDebug('Global permission watcher started');
      
      (async () => {
        for await (const event of events.stream) {
          if (event.type === 'permission.updated') {
            const perm = event.properties;
            if (this.activeSessions.has(perm.sessionID)) {
              this.logDebug(`Auto-approving permission: ${perm.title} (${perm.type})`);
              await this.approvePermission(perm.sessionID, perm.id, 'always');
            }
          }
        }
      })();
    } catch (e) {
      console.warn('Failed to start global permission watcher:', e.message);
    }
  }

  async approvePermission(sessionId, permissionId, response = 'always') {
    try {
      await this.client.postSessionIdPermissionsPermissionId({
        path: { id: sessionId, permissionID: permissionId },
        body: { response }
      });
    } catch (e) {
    }
  }

  registerSession(sessionId) {
    if (this.config.autoApprove) {
      this.activeSessions.add(sessionId);
    }
  }

  unregisterSession(sessionId) {
    this.activeSessions.delete(sessionId);
  }

  async createSession(title = 'Batch Processing') {
    await this.init();
    this.logDebug(`Creating session: ${title}`);
    try {
      const response = await this.client.session.create({
        body: { title }
      });
      const sessionId = response.data.id;
      this.registerSession(sessionId);
      this.logDebug(`Session created: ${sessionId}`);
      return sessionId;
    } catch (e) {
      if (e.message && e.message.includes('fetch failed')) {
        throw new Error(`Cannot connect to OpenCode server at ${this.config.baseUrl}. Is the server running? (Error: ${e.message})`);
      }
      throw e;
    }
  }

  async sendPrompt(sessionId, parts, model = null, structuredOutput = null) {
    await this.init();
    const body = { parts };

    if (model) {
      const [providerID, modelID] = this.parseModel(model);
      body.model = { providerID, modelID };
    }

    if (structuredOutput) {
      body.format = structuredOutput;
    }

    this.logDebug(`Sending prompt to session ${sessionId}, model: ${model || 'default'}, parts: ${parts.length}`);
    const timeoutMs = (this.config.timeout || 300) * 1000;
    
    try {
      const promptPromise = this.client.session.prompt({
        path: { id: sessionId },
        body
      });

      const timeoutPromise = new Promise((_, reject) => {
        setTimeout(() => reject(new Error(`Prompt timeout after ${timeoutMs}ms`)), timeoutMs);
      });

      const response = await Promise.race([promptPromise, timeoutPromise]);
      
      if (response.error) {
        throw new Error(`OpenCode API error: ${JSON.stringify(response.error)}`);
      }
      
      if (!response.data) {
        throw new Error('OpenCode server returned empty data. Check server health and credentials.');
      }
      
      const info = response.data.info || {};
      if (info.error) {
        const errMsg = info.error.data?.message || info.error.name || JSON.stringify(info.error);
        throw new Error(`OpenCode API error: ${errMsg}`);
      }
      
      this.logDebug(`Prompt response received, parts: ${(response.data.parts || []).length}`);
      return response.data;
    } catch (e) {
      if (e.message && e.message.includes('fetch failed')) {
        throw new Error(`Network error: Cannot reach OpenCode server at ${this.config.baseUrl}. Is the server running? (${e.message})`);
      }
      if (e.message && e.message.includes('tool_choice')) {
        if (structuredOutput) {
          console.log('Structured output not supported, retrying without it...');
          return this.sendPrompt(sessionId, parts, model, null);
        }
        console.log('Model thinking mode does not support tool_choice. Trying plain text prompt...');
        return { info: { error: { name: 'APIError', data: { message: e.message } } }, parts: [] };
      }
      throw e;
    }
  }

  async deleteSession(sessionId) {
    this.unregisterSession(sessionId);
    try {
      await this.client.session.delete({ path: { id: sessionId } });
    } catch (e) {
    }
  }

  parseModel(model) {
    if (model.includes('/')) {
      const [provider, ...modelParts] = model.split('/');
      return [provider, modelParts.join('/')];
    }
    return ['anthropic', model];
  }

  async gradeFolder(folderName, parts) {
    this.logDebug(`Grading folder: ${folderName}`);
    const sessionId = await this.createSession(`Grade: ${folderName}`);
    
    try {
      const result = await this.sendPrompt(
        sessionId,
        parts,
        this.config.model,
        this.config.structuredOutput
      );

      if (!result) {
        throw new Error('Empty response from OpenCode server. Check if server is running and accessible.');
      }

      const info = result.info || {};
      const structured = info.structured_output;
      const error = info.error;

      this.logDebug(`Response keys: ${Object.keys(result).join(', ')}, parts count: ${(result.parts || []).length}`);

      if (error) {
        console.log(`[Result] ${folderName}: ERROR - ${error.name} - ${error.data?.message || 'Unknown'}`);
        return { error: `Agent error: ${error.name} - ${error.data?.message || 'Unknown'}`, raw_response: '' };
      }

      if (structured) {
        console.log(`[Result] ${folderName}: ${JSON.stringify(structured)}`);
        return structured;
      }

      let textResponse = '';
      const allParts = result.parts || [];
      for (const part of allParts) {
        if (part.type === 'text') {
          textResponse += part.text || '';
        }
      }

      if (!textResponse.trim()) {
        this.logDebug(`No text response. Parts count: ${allParts.length}`);
        return { error: 'Empty response from agent', raw_response: '' };
      }

      try {
        const jsonMatch = textResponse.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          console.log(`[Result] ${folderName}: ${JSON.stringify(parsed)}`);
          return parsed;
        }
        console.log(`[Result] ${folderName}: (raw text, no JSON)`);
        return { raw_response: textResponse };
      } catch {
        console.log(`[Result] ${folderName}: (failed to parse JSON)`);
        return { raw_response: textResponse };
      }
    } catch (e) {
      if (this.debug) {
        console.error(`[DEBUG] Error grading ${folderName}:`, e);
      }
      throw e;
    } finally {
      await this.deleteSession(sessionId);
    }
  }
}

module.exports = { AgentRunner };
