// Package the notices supplied by runtime dependencies with the static site.
import { readFileSync, readdirSync, writeFileSync } from 'node:fs'
const { packages } = JSON.parse(readFileSync('package-lock.json', 'utf8'))
const notes = ['Third-party software and fonts used in NYC Bus Explorer']
for (const [dir, dep] of Object.entries(packages)) {
  if (!dir || dep.dev || dir.includes('@types/')) continue
  const name = dir.split('node_modules/').at(-1)
  const license = readdirSync(dir).find((n) => /^licen[sc]e(\.(txt|md))?$/i.test(n))
  const text = license
    ? readFileSync(dir + '/' + license, 'utf8')
    : readFileSync(dir + '/README.md', 'utf8')
        .split('## License')
        .at(-1)
  if (!text) throw Error('Missing notice for ' + name)
  notes.push(
    name +
      ' ' +
      dep.version +
      '\n' +
      text
        .trim()
        .replace(/[ \t]+$/gm, '')
        .replace(/\r\n/g, '\n'),
  )
}
writeFileSync(
  'public/THIRD_PARTY_NOTICES.txt',
  notes.join('\n\n---------------------------------------------\n\n') + '\n',
)
