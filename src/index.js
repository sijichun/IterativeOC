const { BatchProcessor } = require('./processor');
const { parseConfig } = require('./config');
const { createProgram } = require('./cli');

module.exports = {
  BatchProcessor,
  parseConfig,
  createProgram
};
