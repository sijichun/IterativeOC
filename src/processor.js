const fs = require('fs');
const path = require('path');
const chalk = require('chalk');
const ora = require('ora');

const { parseConfig } = require('./config');
const { extractAllArchives, isArchive } = require('./extractor');
const { FolderProcessor } = require('./folderProcessor');
const { AgentRunner } = require('./agentRunner');
const { CsvExporter } = require('./csvExporter');

class BatchProcessor {
  constructor(config) {
    this.config = config;
    this.folderProcessor = new FolderProcessor(config);
    this.agentRunner = new AgentRunner(config);
    this.csvExporter = new CsvExporter(config);
    this.failedFolders = [];
  }

  static fromConfigFile(filePath) {
    const config = parseConfig(filePath);
    return new BatchProcessor(config);
  }

  async process(inputPath, filterFile = null) {
    inputPath = path.resolve(inputPath);

    if (!fs.existsSync(inputPath)) {
      throw new Error(`Input path not found: ${inputPath}`);
    }

    let filterList = null;
    if (filterFile) {
      const filterPath = path.resolve(filterFile);
      if (fs.existsSync(filterPath)) {
        filterList = fs.readFileSync(filterPath, 'utf-8')
          .split('\n')
          .map(line => line.trim())
          .filter(line => line.length > 0);
        console.log(chalk.blue(`Filter applied: ${filterList.length} folders from ${filterPath}`));
      } else {
        console.log(chalk.yellow(`Filter file not found: ${filterPath}, processing all folders`));
      }
    }

    const folders = this.getFolders(inputPath, filterList);
    if (folders.length === 0) {
      console.log(chalk.yellow('No folders found to process.'));
      return [];
    }

    console.log(chalk.green(`Found ${folders.length} folders to process.`));

    const results = [];
    for (let i = 0; i < folders.length; i++) {
      const folder = folders[i];
      const folderName = path.basename(folder);
      const spinner = ora(`Processing ${folderName}...`).start();
      let result;
      let succeeded = false;

      for (let attempt = 0; attempt <= this.config.retryCount; attempt++) {
        if (attempt > 0) {
          spinner.text = `Retrying ${folderName} (${attempt}/${this.config.retryCount}) in 10s...`;
          spinner.start();
          await new Promise(resolve => setTimeout(resolve, 10000));
        }

        try {
          result = await this.processFolder(folder);
          succeeded = true;
          results.push(result);
          spinner.succeed(`Done: ${folderName}`);
          break;
        } catch (e) {
          if (attempt < this.config.retryCount) {
            spinner.warn(`Failed ${folderName}, will retry (${attempt + 1}/${this.config.retryCount})`);
          } else {
            spinner.fail(`Failed: ${folderName} (after ${this.config.retryCount + 1} attempts)`);
            result = {
              folder_name: folderName,
              folder_path: folder,
              error: e.message
            };
            results.push(result);
            this.failedFolders.push(folderName);
            if (this.config.debug) {
              console.error(chalk.red(`Error processing ${folderName}:`), e);
            } else {
              console.error(chalk.red(`Error processing ${folderName}: ${e.message}`));
            }
          }
        }
      }

      this.csvExporter.appendRow(result);

      if (this.config.delayBetweenFolders > 0 && i < folders.length - 1) {
        spinner.text = `Waiting ${this.config.delayBetweenFolders}s before next folder...`;
        spinner.start();
        await new Promise(resolve => setTimeout(resolve, this.config.delayBetweenFolders * 1000));
        spinner.stop();
      }
    }

    return results;
  }

  getFolders(inputPath, filterList = null) {
    const folders = [];

    if (fs.statSync(inputPath).isDirectory()) {
      if (this.config.extract) {
        const archives = fs.readdirSync(inputPath)
          .map(f => path.join(inputPath, f))
          .filter(f => fs.statSync(f).isFile() && isArchive(f));

        if (archives.length > 0) {
          console.log(chalk.blue(`Extracting ${archives.length} archives...`));
          extractAllArchives(inputPath, this.config.extractExtensions);
        }
      }

      for (const item of fs.readdirSync(inputPath)) {
        const itemPath = path.join(inputPath, item);
        if (fs.statSync(itemPath).isDirectory()) {
          if (filterList) {
            if (filterList.includes(item) || filterList.includes(path.basename(itemPath))) {
              folders.push(itemPath);
            }
          } else {
            folders.push(itemPath);
          }
        }
      }
    } else {
      if (!filterList || filterList.includes(path.basename(inputPath))) {
        folders.push(inputPath);
      }
    }

    return folders.sort();
  }

  async processFolder(folder) {
    const folderData = this.folderProcessor.process(folder);
    const prompt = this.folderProcessor.buildPrompt(folderData);

    const scores = await this.agentRunner.gradeFolder(folderData.folderName, prompt);

    const result = {
      folder_name: folderData.folderName,
      folder_path: folderData.folderPath
    };

    if (typeof scores === 'object' && scores !== null) {
      Object.assign(result, scores);
    } else {
      result.raw_response = String(scores);
    }

    return result;
  }

  saveFailedList(inputPath) {
    if (this.failedFolders.length > 0) {
      const failedPath = path.join(inputPath, 'failed.txt');
      fs.writeFileSync(failedPath, this.failedFolders.join('\n') + '\n', 'utf-8');
      console.log(chalk.yellow(`Failed folders saved to: ${failedPath} (${this.failedFolders.length} folders)`));
    }
  }

  async run(inputPath, outputPath = null, filterFile = null) {
    inputPath = path.resolve(inputPath);
    if (!outputPath) {
      outputPath = path.join(inputPath, this.config.outputCsv);
    }

    this.csvExporter.init(outputPath);
    console.log(chalk.green(`CSV initialized: ${outputPath}`));

    const results = await this.process(inputPath, filterFile);

    this.saveFailedList(inputPath);
    console.log(chalk.green(`Results saved to: ${outputPath}`));

    return outputPath;
  }
}

module.exports = { BatchProcessor };
