const fs = require('fs');
const yaml = require('js-yaml');

const DEFAULT_CONFIG = {
  agent: 'build',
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
  outputFields: null,
  structuredOutput: null,
  csvColumns: null
};

function buildOutputFields(rawFields) {
  if (!rawFields || typeof rawFields !== 'object' || Array.isArray(rawFields)) {
    throw new Error('output_fields must be a mapping of field names to field definitions');
  }

  const properties = {};
  const required = [];
  const outputFields = {};

  for (const [key, definition] of Object.entries(rawFields)) {
    if (!definition || typeof definition !== 'object' || Array.isArray(definition)) {
      throw new Error(`output_fields.${key} must be an object`);
    }

    const {
      column,
      label,
      required: requiredFlag,
      optional,
      ...schemaDefinition
    } = definition;

    const schemaProperty = { ...schemaDefinition };
    if (!schemaProperty.type) {
      schemaProperty.type = 'string';
    }

    const isRequired = requiredFlag !== false && optional !== true;
    properties[key] = schemaProperty;
    if (isRequired) {
      required.push(key);
    }

    const description = schemaProperty.description || '';
    outputFields[key] = {
      type: schemaProperty.type,
      description,
      // description doubles as the CSV column label unless explicitly overridden
      column: column || label || description || null,
      required: isRequired,
      schema: schemaProperty
    };
  }

  const schema = {
    type: 'object',
    properties
  };
  if (required.length > 0) {
    schema.required = required;
  }

  return { outputFields, schema };
}

function parseConfig(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');

  const frontmatterMatch = content.match(/^---\s*\r?\n([\s\S]*?)\r?\n---\s*\r?\n([\s\S]*)$/);

  let metadata = {};
  let markdownContent = content;

  if (frontmatterMatch) {
    metadata = yaml.load(frontmatterMatch[1]) || {};
    markdownContent = frontmatterMatch[2];
  }

  if (!metadata || typeof metadata !== 'object' || Array.isArray(metadata)) {
    throw new Error('YAML frontmatter must be a mapping');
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

  const rawOutputFields = metadata.output_fields || metadata.fields;
  if (rawOutputFields) {
    const { outputFields, schema } = buildOutputFields(rawOutputFields);
    config.outputFields = outputFields;
    config.structuredOutput = {
      type: 'json_schema',
      schema
    };

    // Field description is the CSV header by default (column is an optional
    // override). Legacy csv_columns can still map built-in columns
    // (folder_name, folder_path, error) and fields without a description.
    const legacyColumns = (metadata.csv_columns && typeof metadata.csv_columns === 'object')
      ? metadata.csv_columns
      : {};
    const csvColumns = { ...legacyColumns };
    for (const [key, field] of Object.entries(outputFields)) {
      const legacyLabel = legacyColumns[key];
      csvColumns[key] = field.column || legacyLabel || key;
    }
    config.csvColumns = Object.keys(csvColumns).length > 0 ? csvColumns : null;
  } else {
    if (metadata.structured_output) config.structuredOutput = metadata.structured_output;
    if (metadata.csv_columns) config.csvColumns = metadata.csv_columns;
  }

  config.promptTemplate = markdownContent.trim();

  validateConfig(config);

  return config;
}

function validateConfig(config) {
  if (!config.promptTemplate) {
    throw new Error('prompt_template is required');
  }

  if (config.outputFields) {
    for (const [key, field] of Object.entries(config.outputFields)) {
      if (!field.schema || !field.schema.type) {
        throw new Error(`output_fields.${key} must have a valid type`);
      }
    }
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

module.exports = { parseConfig, validateConfig, DEFAULT_CONFIG };
