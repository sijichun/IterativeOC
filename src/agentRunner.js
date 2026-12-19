// @opencode/client's shared event stream uses Promise.withResolvers, which is
// not available on older Node.js 18 installations.
if (typeof Promise.withResolvers !== 'function') {
  Promise.withResolvers = function withResolvers() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    return { promise, resolve, reject };
  };
}

class AgentRunner {
  constructor(config) {
    this.config = config;
    this.client = null;
    this.activeSessions = new Set();
    this.permissionWatcherStarted = false;
    this.eventAbortController = null;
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
      const { OpenCode } = await import('@opencode/client');
      const headers = this.buildAuthHeaders();
      this.client = OpenCode.make({
        baseUrl: this.config.baseUrl,
        headers: Object.keys(headers).length > 0 ? headers : undefined
      });
    }
    if (this.config.autoApprove && !this.permissionWatcherStarted) {
      this.permissionWatcherStarted = true;
      this.startPermissionWatcher();
    }
  }

  startPermissionWatcher() {
    const controller = new AbortController();
    this.eventAbortController = controller;

    const consumeEvents = async () => {
      try {
        this.logDebug('Global permission watcher started');
        for await (const event of this.client.event.subscribe({
          types: ['permission.asked', 'form.created'],
          signal: controller.signal
        })) {
          if (event.type === 'permission.asked') {
            const permission = event.data || {};
            if (this.activeSessions.has(permission.sessionID)) {
              this.logDebug(
                `Auto-approving permission: ${permission.action || 'unknown'} (${permission.id})`
              );
              await this.approvePermission(permission.sessionID, permission.id, 'always');
            }
          } else if (event.type === 'form.created') {
            const form = event.data && event.data.form;
            if (form && this.activeSessions.has(form.sessionID)) {
              this.logDebug(`Auto-cancelling form: ${form.title || form.id}`);
              await this.cancelForm(form.sessionID, form.id);
            }
          }
        }
      } catch (e) {
        if (!controller.signal.aborted) {
          this.logDebug('Permission watcher stopped:', e.message);
        }
      }
    };

    consumeEvents();
  }

  async approvePermission(sessionId, permissionId, decision = 'always') {
    try {
      await this.client.permission.reply({
        sessionID: sessionId,
        requestID: permissionId,
        decision
      });
    } catch (e) {
      this.logDebug(`Failed to reply to permission ${permissionId}:`, e.message);
    }
  }

  async cancelForm(sessionId, formId) {
    try {
      await this.client.session.form.cancel({
        sessionID: sessionId,
        formID: formId,
        message: 'Batch processing does not accept interactive questions.'
      });
    } catch (e) {
      this.logDebug(`Failed to cancel form ${formId}:`, e.message);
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

  formatConnectionError(error) {
    if (
      error &&
      (error.reason === 'Transport' ||
        (error.message && /fetch failed|ECONNREFUSED|ENOTFOUND/i.test(error.message)))
    ) {
      return new Error(
        `Cannot connect to OpenCode server at ${this.config.baseUrl}. Is the server running? (${error.message})`
      );
    }
    return error;
  }

  async createSession(title = 'Batch Processing') {
    await this.init();
    this.logDebug(`Creating session: ${title}`);
    try {
      const body = { title };
      if (this.config.agent) {
        body.agent = this.config.agent;
      }
      if (this.config.model) {
        body.model = this.parseModel(this.config.model);
      }
      if (this.config.autoApprove) {
        // Session rules are evaluated after the agent rules, so these approval
        // rules allow the agent to run without interactive prompts.
        body.permissions = [
          { action: '*', resource: '*', effect: 'allow' },
          { action: 'question', resource: '*', effect: 'deny' }
        ];
      }

      const session = await this.client.session.create(body);
      const sessionId = session.id;
      this.registerSession(sessionId);
      this.logDebug(`Session created: ${sessionId}`);
      return sessionId;
    } catch (e) {
      throw this.formatConnectionError(e);
    }
  }

  async sendPrompt(sessionId, text) {
    await this.init();
    this.logDebug(`Sending prompt to session ${sessionId}, model: ${this.config.model || 'default'}`);

    const timeoutMs = (this.config.timeout || 300) * 1000;
    let timer = null;

    try {
      const timeoutPromise = new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error(`Prompt timeout after ${timeoutMs}ms`)), timeoutMs);
      });

      const runPromise = (async () => {
        await this.client.session.prompt({
          sessionID: sessionId,
          text
        });

        if (typeof this.client.session.wait === 'function') {
          await this.client.session.wait({ sessionID: sessionId });
        } else {
          await this.client.experimental.session.wait({ sessionID: sessionId });
        }

        return this.client.session.context({ sessionID: sessionId });
      })();

      const messages = await Promise.race([runPromise, timeoutPromise]);
      this.logDebug(`Prompt completed, context messages: ${(messages || []).length}`);
      return messages || [];
    } catch (e) {
      if (e && e.message && e.message.startsWith('Prompt timeout after')) {
        try {
          await this.client.session.interrupt({ sessionID: sessionId });
        } catch (interruptError) {
          this.logDebug('Failed to interrupt timed out session:', interruptError.message);
        }
      }
      throw this.formatConnectionError(e);
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async deleteSession(sessionId) {
    this.unregisterSession(sessionId);
    try {
      await this.client.session.remove({ sessionID: sessionId });
    } catch (e) {
      this.logDebug(`Failed to remove session ${sessionId}:`, e.message);
    }
  }

  parseModel(model) {
    if (model && typeof model === 'object') {
      return model;
    }
    if (typeof model === 'string' && model.includes('/')) {
      const [provider, ...modelParts] = model.split('/');
      return { providerID: provider, id: modelParts.join('/') };
    }
    return { providerID: 'anthropic', id: model };
  }

  extractAssistantText(messages) {
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];
      if (!message || message.type !== 'assistant') continue;

      const content = Array.isArray(message.content) ? message.content : [];
      const text = content
        .filter(part => part && part.type === 'text')
        .map(part => part.text || '')
        .join('');

      if (text.trim()) {
        return text;
      }
    }
    return '';
  }

  extractJson(text) {
    const expectedKeys = Object.keys(
      (this.config.outputFields &&
        this.config.outputFields) ||
      (this.config.structuredOutput &&
        this.config.structuredOutput.schema &&
        this.config.structuredOutput.schema.properties) ||
      {}
    );

    const candidates = [];
    const raw = String(text || '').trim();
    if (raw) candidates.push(raw);

    for (const match of raw.matchAll(/```(?:json)?\s*([\s\S]*?)```/gi)) {
      candidates.push(match[1].trim());
    }

    for (let start = 0; start < raw.length; start++) {
      if (raw[start] !== '{') continue;
      let depth = 0;
      let inString = false;
      let escaped = false;
      for (let i = start; i < raw.length; i++) {
        const ch = raw[i];
        if (inString) {
          if (escaped) {
            escaped = false;
          } else if (ch === '\\') {
            escaped = true;
          } else if (ch === '"') {
            inString = false;
          }
          continue;
        }
        if (ch === '"') {
          inString = true;
        } else if (ch === '{') {
          depth++;
        } else if (ch === '}') {
          depth--;
          if (depth === 0) {
            candidates.push(raw.slice(start, i + 1));
            break;
          }
        }
      }
    }

    let best = null;
    let bestScore = -1;
    for (const candidate of candidates) {
      try {
        const parsed = JSON.parse(candidate);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) continue;
        const score = expectedKeys.length > 0
          ? expectedKeys.filter(key => key in parsed).length
          : Object.keys(parsed).length;
        if (score >= bestScore) {
          best = parsed;
          bestScore = score;
        }
      } catch {
        // ignore non-JSON candidates
      }
    }

    return best;
  }

  formatAgentError(error) {
    if (!error) return 'Unknown';
    const name = error.type || error.name || 'Unknown';
    const message = error.message || (error.data && error.data.message) || 'Unknown';
    return `Agent error: ${name} - ${message}`;
  }

  extractResult(folderName, messages) {
    const list = Array.isArray(messages) ? messages : [];

    const lastIdle = [...list].reverse().find(message => message && message.type === 'idle');
    const lastAssistant = [...list].reverse().find(message => message && message.type === 'assistant');

    if (lastAssistant && lastAssistant.error) {
      console.log(`[Result] ${folderName}: ERROR - ${this.formatAgentError(lastAssistant.error)}`);
      return { error: this.formatAgentError(lastAssistant.error), raw_response: '' };
    }

    if (lastIdle && lastIdle.outcome === 'failed' && lastIdle.error) {
      console.log(`[Result] ${folderName}: ERROR - ${this.formatAgentError(lastIdle.error)}`);
      return { error: this.formatAgentError(lastIdle.error), raw_response: '' };
    }

    const textResponse = this.extractAssistantText(list);
    if (!textResponse.trim()) {
      this.logDebug(`No text response. Messages count: ${list.length}`);
      return { error: 'Empty response from agent', raw_response: '' };
    }

    const parsed = this.extractJson(textResponse);
    if (parsed) {
      console.log(`[Result] ${folderName}: ${JSON.stringify(parsed)}`);
      return parsed;
    }

    console.log(`[Result] ${folderName}: (raw text, no JSON)`);
    return { raw_response: textResponse };
  }

  async gradeFolder(folderName, promptText) {
    this.logDebug(`Grading folder: ${folderName}`);
    const sessionId = await this.createSession(`Grade: ${folderName}`);

    try {
      const messages = await this.sendPrompt(sessionId, promptText);
      return this.extractResult(folderName, messages);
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
