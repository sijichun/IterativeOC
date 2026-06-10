const fs = require('fs');
const path = require('path');

class CsvExporter {
  constructor(config) {
    this.config = config;
    this.outputPath = null;
    this.headerWritten = false;
    this.fieldnames = null;
    this.csvColumns = config.csvColumns || null;
  }

  init(outputPath) {
    outputPath = path.resolve(outputPath);
    fs.writeFileSync(outputPath, '\ufeff', { encoding: 'utf-8' });
    this.outputPath = outputPath;
    this.headerWritten = false;
    this.fieldnames = null;
  }

  appendRow(row) {
    if (!this.headerWritten) {
      this.fieldnames = this.getFieldnames([row]);
      const headerLine = this.fieldnames.map(f => this.escapeCsv(f)).join(',') + '\n';
      fs.appendFileSync(this.outputPath, headerLine, 'utf-8');
      this.headerWritten = true;
    }

    const line = this.fieldnames.map(field => {
      let originalKey = field;
      if (this.csvColumns) {
        for (const [k, v] of Object.entries(this.csvColumns)) {
          if (v === field) {
            originalKey = k;
            break;
          }
        }
      }
      const value = row[originalKey] !== undefined ? row[originalKey] : '';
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

  getFieldnames(results) {
    if (results.length === 0) return [];

    const first = results[0];
    const baseFields = ['folder_name', 'folder_path'];
    const scoreFields = Object.keys(first).filter(
      k => !baseFields.includes(k) && k !== 'error'
    );

    const fieldnames = [...baseFields, ...scoreFields];
    if ('error' in first) {
      fieldnames.push('error');
    }

    if (this.csvColumns) {
      return fieldnames.map(f => this.csvColumns[f] || f);
    }

    return fieldnames;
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
