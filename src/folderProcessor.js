const fs = require('fs');
const path = require('path');
const { minimatch } = require('minimatch');

class FolderProcessor {
  constructor(config) {
    this.config = config;
  }

  process(folderPath) {
    if (!fs.existsSync(folderPath)) {
      throw new Error(`Folder not found: ${folderPath}`);
    }

    const result = {
      folderPath: folderPath,
      folderName: path.basename(folderPath),
      files: [],
      textContents: [],
      totalSize: 0
    };

    for (const filePath of this.walkFiles(folderPath)) {
      const relPath = path.relative(folderPath, filePath);
      const unixPath = relPath.replace(/\\/g, '/');
      const fileSize = fs.statSync(filePath).size;

      if (fileSize > this.config.maxFileSize) continue;

      result.totalSize += fileSize;
      if (result.totalSize > this.config.maxTotalSize) break;

      result.files.push(unixPath);

      const mimeType = getMimeType(filePath);
      
      if (mimeType && mimeType.startsWith('text/')) {
        try {
          const content = fs.readFileSync(filePath, 'utf-8');
          result.textContents.push({ path: unixPath, content });
        } catch (e) {
        }
      }
    }

    return result;
  }

  *walkFiles(folderPath) {
    const entries = fs.readdirSync(folderPath, { withFileTypes: true, recursive: true });
    
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      
      const fullPath = path.join(entry.parentPath || entry.path || folderPath, entry.name);
      const relPath = path.relative(folderPath, fullPath);
      const unixPath = relPath.replace(/\\/g, '/');

      const included = this.config.includePatterns.some(p => minimatch(unixPath, p));
      const excluded = this.config.excludePatterns.some(p => minimatch(unixPath, p));

      if (!included || excluded) continue;

      yield fullPath;
    }
  }

  buildPrompt(folderData) {
    const textContents = folderData.textContents
      .map(item => `--- File: ${item.path} ---\n${item.content}`)
      .join('\n\n');

    let prompt = this.config.promptTemplate
      .replace(/\{folder_path\}/g, () => folderData.folderPath)
      .replace(/\{folder_name\}/g, () => folderData.folderName)
      .replace(/\{folder_contents\}/g, () => textContents);

    const schemaPrompt = this.buildSchemaPrompt();
    if (schemaPrompt) {
      prompt += '\n\n' + schemaPrompt;
    }

    return prompt;
  }

  buildSchemaPrompt() {
    const so = this.config.structuredOutput;
    if (!so || so.type !== 'json_schema' || !so.schema) return null;

    const schema = so.schema;
    const props = schema.properties || {};
    const required = schema.required || [];

    if (Object.keys(props).length === 0) return null;

    const lines = [];
    lines.push('Please return your evaluation as a JSON object with the following structure:');
    lines.push('```json');
    lines.push('{');

    const entries = Object.entries(props);
    entries.forEach(([key, value], index) => {
      const type = value.type || 'any';
      const desc = value.description || '';
      const optional = !required.includes(key);
      const note = [desc, optional ? '(optional)' : ''].filter(Boolean).join(' ');
      const comment = note ? ` // ${note}` : '';
      const comma = index < entries.length - 1 ? ',' : '';
      lines.push(`  "${key}": <${type}>${comma}${comment}`);
    });

    lines.push('}');
    lines.push('```');

    if (required.length > 0) {
      lines.push(`Required fields: ${required.join(', ')}`);
    }

    lines.push('Return ONLY the JSON object, without any additional text or explanation.');
    return lines.join('\n');
  }
}

function getMimeType(filePath) {
  const ext = path.extname(filePath).toLowerCase();
  const mimeTypes = {
    '.txt': 'text/plain',
    '.md': 'text/markdown',
    '.csv': 'text/csv',
    '.json': 'application/json',
    '.js': 'text/javascript',
    '.ts': 'text/typescript',
    '.html': 'text/html',
    '.css': 'text/css',
    '.py': 'text/x-python'
  };
  return mimeTypes[ext] || null;
}

module.exports = { FolderProcessor };
