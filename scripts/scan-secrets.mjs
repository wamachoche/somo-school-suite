// Scan the files that git tracks for credentials.
//
// Run with: npm run security:secrets
// The test suite also imports scanRepository(), so a new secret fails a test.
import { execFileSync } from 'node:child_process';
import { readFileSync, statSync } from 'node:fs';

const TEXT_FILE = /\.(?:js|jsx|mjs|cjs|ts|tsx|json|md|txt|html|css|yml|yaml|sh|sql|toml|example|env)$/i;

const RULES = [
  { name: 'private key block', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/g },
  { name: 'AWS access key', re: /\bAKIA[0-9A-Z]{16}\b/g },
  { name: 'GitHub token', re: /\bgh[pousr]_[A-Za-z0-9]{36,}\b/g },
  { name: 'GitHub fine-grained token', re: /\bgithub_pat_[A-Za-z0-9_]{60,}\b/g },
  { name: 'Neon API key', re: /\bnapi_[A-Za-z0-9]{20,}\b/g },
  { name: 'Slack token', re: /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g },
  { name: 'Google API key', re: /\bAIza[0-9A-Za-z_-]{35}\b/g },
  { name: 'Stripe live secret', re: /\bsk_live_[A-Za-z0-9]{20,}\b/g },
  { name: 'SendGrid key', re: /\bSG\.[A-Za-z0-9_-]{22}\.[A-Za-z0-9_-]{43}\b/g },
  {
    name: 'database URL with a password',
    re: /postgres(?:ql)?:\/\/[^\s:@/]+:([^\s@/]+)@[^\s/]+/g,
    keep: (match) => {
      const password = match[1];
      const placeholder = /^(?:postgres|password|pass|example|changeme|xxxx|user|username|your[-_ ]?\w+|\$\{[^}]+\}|<[^>]+>|[A-Z_]+)$/i;
      return !placeholder.test(password) && !/@(?:localhost|127\.0\.0\.1)/.test(match[0]);
    },
  },
];

export function scanText(name, content) {
  const findings = [];
  const lines = content.split('\n');
  for (const [index, line] of lines.entries()) {
    for (const rule of RULES) {
      const re = new RegExp(rule.re.source, rule.re.flags);
      let match;
      while ((match = re.exec(line)) !== null) {
        if (rule.keep && !rule.keep(match)) continue;
        findings.push({ file: name, line: index + 1, rule: rule.name });
      }
    }
  }
  return findings;
}

function trackedFiles(cwd) {
  const output = execFileSync('git', ['ls-files', '-z'], { cwd, encoding: 'utf8' });
  return output.split('\0').filter(Boolean);
}

export function scanRepository(cwd = process.cwd()) {
  const findings = [];
  for (const file of trackedFiles(cwd)) {
    if (!TEXT_FILE.test(file)) continue;
    let stat;
    try {
      stat = statSync(`${cwd}/${file}`);
    } catch {
      continue;
    }
    if (!stat.isFile() || stat.size > 2_000_000) continue;
    const content = readFileSync(`${cwd}/${file}`, 'utf8');
    if (content.includes('\0')) continue;
    findings.push(...scanText(file, content));
  }
  return findings;
}

export function trackedDangerous(cwd = process.cwd()) {
  return trackedFiles(cwd).filter((file) =>
    /(^|\/)\.env$|(^|\/)\.env\.local$|(^|\/)\.pgdata\/|(^|\/)dist\//.test(file)
  );
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const findings = scanRepository();
  const dangerous = trackedDangerous();
  for (const item of findings) {
    console.error(`${item.file}:${item.line}: possible ${item.rule}`);
  }
  for (const file of dangerous) {
    console.error(`${file}: this file must not be tracked by git`);
  }
  if (findings.length || dangerous.length) {
    console.error(`Found ${findings.length + dangerous.length} problem(s).`);
    process.exit(1);
  }
  console.log('No secrets in the tracked files.');
}
