const fs = require('fs');
const path = require('path');
const AdmZip = require('adm-zip');
const tar = require('tar');

const SUPPORTED_EXTENSIONS = {
  '.zip': 'zip',
  '.tar': 'tar',
  '.tar.gz': 'tar.gz',
  '.tgz': 'tar.gz',
  '.rar': 'rar',
  '.7z': '7z'
};

function isArchive(filePath) {
  const nameLower = path.basename(filePath).toLowerCase();
  return Object.keys(SUPPORTED_EXTENSIONS).some(ext => nameLower.endsWith(ext));
}

function getArchiveType(filePath) {
  const nameLower = path.basename(filePath).toLowerCase();
  for (const [ext, type] of Object.entries(SUPPORTED_EXTENSIONS)) {
    if (nameLower.endsWith(ext)) return type;
  }
  return null;
}

async function extractArchive(archivePath, outputDir = null) {
  if (!fs.existsSync(archivePath)) {
    throw new Error(`Archive not found: ${archivePath}`);
  }
  
  if (!outputDir) {
    const basename = path.basename(archivePath);
    if (basename.toLowerCase().endsWith('.tar.gz') || basename.toLowerCase().endsWith('.tgz')) {
      outputDir = path.join(path.dirname(archivePath), basename.replace(/\.tar\.gz$|\.tgz$/i, ''));
    } else {
      outputDir = path.join(path.dirname(archivePath), path.parse(basename).name);
    }
  }
  
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }
  
  const archType = getArchiveType(archivePath);
  
  switch (archType) {
    case 'zip':
      await extractZip(archivePath, outputDir);
      break;
    case 'tar':
    case 'tar.gz':
      await extractTar(archivePath, outputDir);
      break;
    case 'rar':
      await extractRar(archivePath, outputDir);
      break;
    case '7z':
      await extract7z(archivePath, outputDir);
      break;
    default:
      throw new Error(`Unsupported archive type: ${archivePath}`);
  }
  
  return outputDir;
}

async function extractZip(archivePath, outputDir) {
  try {
    const zip = new AdmZip(archivePath);
    zip.extractAllTo(outputDir, true);
  } catch (err) {
    console.warn(`adm-zip failed for ${archivePath}, falling back to 7z: ${err.message}`);
    await extractWith7z(archivePath, outputDir);
  }
}

async function extractRar(archivePath, outputDir) {
  await extractWith7z(archivePath, outputDir);
}

async function extractWith7z(archivePath, outputDir) {
  const { spawn } = require('child_process');
  
  return new Promise((resolve, reject) => {
    const proc = spawn('7z', ['x', archivePath, `-o${outputDir}`, '-y']);
    let stderr = '';
    
    proc.stderr.on('data', (data) => {
      stderr += data.toString();
    });
    
    proc.on('close', (code) => {
      if (code === 0) resolve();
      else reject(new Error(`7z extraction failed with code ${code}: ${stderr.trim() || 'No error details'}`));
    });
    proc.on('error', reject);
  });
}

async function extractTar(archivePath, outputDir) {
  await tar.x({
    file: archivePath,
    cwd: outputDir
  });
}

async function extract7z(archivePath, outputDir) {
  await extractWith7z(archivePath, outputDir);
}

async function extractAllArchives(directory, extensions = null) {
  const extracted = [];
  
  if (!fs.existsSync(directory)) return extracted;
  
  const items = fs.readdirSync(directory);
  
  for (const item of items) {
    const itemPath = path.join(directory, item);
    const stat = fs.statSync(itemPath);
    
    if (stat.isFile() && isArchive(itemPath)) {
      try {
        const outputDir = await extractArchive(itemPath);
        extracted.push(outputDir);
      } catch (e) {
        console.warn(`Warning: Failed to extract ${itemPath}: ${e.message}`);
      }
    }
  }
  
  return extracted;
}

module.exports = {
  isArchive,
  getArchiveType,
  extractArchive,
  extractAllArchives
};
