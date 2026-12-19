const fs = require('fs');
const path = require('path');

class CsvExporter {
  constructor(config) {
    this.config = config;
    this.outputPath = null;
    this.headerWritten = false;
    this.fieldkeys = null;
    this.csvColumns = config.csvColumns || null;
  }

  init(outputPath) {
    outputPath = path.resolve(outputPath);
    fs.writeFileSync(outputPath, '\ufeff', { encoding: 'utf-8' });
    this.outputPath = outputPath;
    this.headerWritten = false;
    this.fieldkeys = null;
  }

  labelFor(key) {
    if (this.csvColumns && this.csvColumns[key] !== undefined) {
      return this.csvColumns[key];
    }
    return key;
  }

  appendRow(row) {
    if (!this.headerWritten) {
      this.fieldkeys = this.getFieldKeys([row]);
      const headerLine = this.fieldkeys.map(key => this.escapeCsv(this.labelFor(key))).join(',') + '\n';
      fs.appendFileSync(this.outputPath, headerLine, 'utf-8');
      this.headerWritten = true;
    }

    const line = this.fieldkeys.map(field => {
      const value = row[field] !== undefined ? row[field] : '';
      return this.escapeCsv(value);
    }).join(',') + '\n';

    fs.appendFileSync(this.outputPath, line, 'utf-8');
  }

  escapeCsv(value) {
    const str = String(value ?? '');
    if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  getFieldKeys(results) {
    if (results.length === 0) return [];

    const first = results[0];
    const baseFields = ['folder_name', 'folder_path'];
    const keys = [];
    const add = key => {
      if (!keys.includes(key)) keys.push(key);
    };

    baseFields.forEach(add);

    if (this.config.outputFields) {
      Object.keys(this.config.outputFields).forEach(add);
    }

    for (const key of Object.keys(first)) {
      if (key === 'error') continue;
      add(key);
    }

    if ('error' in first) {
      add('error');
    }

    return keys;
  }

  getFieldnames(results) {
    return this.getFieldKeys(results).map(key => this.labelFor(key));
  }

  export(results, outputPath = null) {
    if (!outputPath) {
      outputPath = this.config.outputCsv;
    }
    outputPath = path.resolve(outputPath);

    if (results.length === 0) {
      fs.writeFileSync(outputPath, '');
      return outputPath;
    }

    this.init(outputPath);
    for (const row of results) {
      this.appendRow(row);
    }
    return outputPath;
  }
}

module.exports = { CsvExporter };
