const fs = require('fs');
const path = require('path');
const yaml = require('js-yaml');

const DEFAULT_CONFIG = {
  agent: 'Build',
  model: null,
  baseUrl: 'http://localhost:4096',
  username: 'opencode',
  password: null,
  extract: true,
  extractExtensions: ['.zip', '.tar', '.tar.gz', '.tgz', '.rar', '.7z'],
  maxFileSize: 1024 * 1024,
  maxTotalSize: 10 * 1024 * 1024,
  timeout: 300,
  delayBetweenFolders: 0,
  retryCount: 0,
  autoApprove: true,
  includePatterns: ['**/*'],
  excludePatterns: [
    '*.pyc', '__pycache__/*', '.git/*', '.env', '*.env',
    '*.dta', '*.csv',
    'node_modules/*', '.DS_Store', 'Thumbs.db'
  ],
  outputCsv: 'results.csv',
  structuredOutput: null,
  csvColumns: null
};

function parseConfig(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');
  
  const frontmatterMatch = content.match(/^---\s*\n([\s\S]*?)\n---\s*\n([\s\S]*)$/);
  
  let metadata = {};
  let markdownContent = content;
  
  if (frontmatterMatch) {
    metadata = yaml.load(frontmatterMatch[1]) || {};
    markdownContent = frontmatterMatch[2];
  }
  
  const config = { ...DEFAULT_CONFIG };
  
  if (metadata.agent) config.agent = metadata.agent;
  if (metadata.model) config.model = metadata.model;
  if (metadata.base_url) config.baseUrl = metadata.base_url;
  if (metadata.baseUrl) config.baseUrl = metadata.baseUrl;
  if (metadata.username) config.username = metadata.username;
  if (metadata.password) config.password = metadata.password;
  if (metadata.extract !== undefined) config.extract = metadata.extract;
  if (metadata.extract_extensions) config.extractExtensions = metadata.extract_extensions;
  if (metadata.max_file_size) config.maxFileSize = metadata.max_file_size;
  if (metadata.max_total_size) config.maxTotalSize = metadata.max_total_size;
  if (metadata.timeout) config.timeout = metadata.timeout;
  if (metadata.delay_between_folders !== undefined) config.delayBetweenFolders = metadata.delay_between_folders;
  if (metadata.retry_count !== undefined) config.retryCount = metadata.retry_count;
  if (metadata.auto_approve !== undefined) config.autoApprove = metadata.auto_approve;
  if (metadata.include_patterns) config.includePatterns = metadata.include_patterns;
  if (metadata.exclude_patterns) config.excludePatterns = metadata.exclude_patterns;
  if (metadata.output_csv) config.outputCsv = metadata.output_csv;
  if (metadata.structured_output) config.structuredOutput = metadata.structured_output;
  if (metadata.csv_columns) config.csvColumns = metadata.csv_columns;
  
  config.promptTemplate = markdownContent.trim();
  
  validateConfig(config);
  
  return config;
}

function validateConfig(config) {
  if (!config.promptTemplate) {
    throw new Error('prompt_template is required');
  }
  
  if (config.structuredOutput) {
    if (!config.structuredOutput.type) {
      throw new Error("structured_output must have 'type' field");
    }
    if (config.structuredOutput.type === 'json_schema' && !config.structuredOutput.schema) {
      throw new Error("json_schema structured_output must have 'schema' field");
    }
  }
}

module.exports = { parseConfig, validateConfig };
