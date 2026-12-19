const { Command } = require('commander');
const chalk = require('chalk');
const { parseConfig } = require('./config');
const { BatchProcessor } = require('./processor');

function createProgram() {
  const program = new Command();

  program
    .name('opencode-batch')
    .description('Batch folder processor using the OpenCode V2 client')
    .version('0.1.0');

  program
    .requiredOption('-c, --config <path>', 'Path to configuration markdown file')
    .option('-i, --input <path>', 'Input directory or folder to process')
    .option('-o, --output <path>', 'Output CSV file path')
    .option('--filter <file>', 'Only process folders listed in the filter file (e.g., failed.txt)')
    .option('--validate', 'Validate configuration file only', false)
    .option('--debug', 'Enable debug output', false)
    .action(async (options) => {
      try {
        const config = parseConfig(options.config);
        config.debug = options.debug;
        console.log(chalk.green('Configuration loaded successfully.'));

        if (options.validate) {
          console.log(chalk.green('Configuration is valid.'));
          process.exit(0);
        }

        if (!options.input) {
          console.error(chalk.red('Error: --input is required (unless using --validate)'));
          process.exit(1);
        }

        const processor = new BatchProcessor(config);
        const outputPath = await processor.run(options.input, options.output, options.filter);
        console.log(chalk.green(`Processing complete. Output: ${outputPath}`));
        process.exit(0);
      } catch (e) {
        if (options.debug) {
          console.error(chalk.red(e));
        } else {
          console.error(chalk.red(`Error: ${e.message}`));
        }
        process.exit(1);
      }
    });

  return program;
}

module.exports = { createProgram };
