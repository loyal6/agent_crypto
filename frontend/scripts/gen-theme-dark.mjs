import { execFileSync } from 'node:child_process'
import { readFileSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import postcss from 'postcss'

const REPO = path.resolve(import.meta.dirname, '..', '..')
const COMMIT = process.argv[2] ?? '921da80'
const OUT = path.join(REPO, 'frontend', 'src', 'styles', 'theme-dark.css')
const PREFIX = 'html.dark[data-theme="dark"]'

function git(args) {
  return execFileSync('git', ['-C', REPO, ...args], { encoding: 'utf8' })
}

const files = git(['ls-tree', '-r', '--name-only', COMMIT, 'frontend/src'])
  .split(/\r?\n/)
  .filter((f) => f.endsWith('.vue') || f.endsWith('.css'))

function styleBlocks(source, isVue) {
  if (!isVue) return [source]
  const blocks = []
  const re = /<style[^>]*>([\s\S]*?)<\/style>/g
  let m
  while ((m = re.exec(source))) blocks.push(m[1])
  return blocks
}

function stripDeepPseudo(selector) {
  let s = selector.trim()
  const tokens = [':deep(', '::v-deep(', ':global(', '::v-deep ', ':deep ']
  let guard = 0
  while (guard++ < 8) {
    let hit = false
    for (const token of tokens) {
      const i = s.indexOf(token)
      if (i === -1) continue
      hit = true
      if (!token.endsWith('(')) {
        s = s.slice(0, i) + s.slice(i + token.length)
        continue
      }
      // strip token + matching closing paren
      let depth = 0
      let end = -1
      for (let k = i + token.length - 1; k < s.length; k++) {
        if (s[k] === '(') depth++
        else if (s[k] === ')') {
          depth--
          if (depth === 0) {
            end = k
            break
          }
        }
      }
      if (end === -1) {
        s = s.slice(0, i) + s.slice(i + token.length)
      } else {
        s = s.slice(0, i) + s.slice(i + token.length, end) + s.slice(end + 1)
      }
    }
    if (!hit) break
  }
  return s.replace(/\s+/g, ' ').trim()
}

function scopeSelector(selector) {
  let s = stripDeepPseudo(selector)
  if (!s) return null
  if (s === ':root' || s === 'html' || s === 'body' || s === '*') s = ''
  if (s.startsWith(':root')) s = s.replace(/^:root/, '')
  if (!s) return PREFIX
  // keep at-rules / nested pseudo like ::selection
  return `${PREFIX} ${s}`
}

const KEEP = /^(--|color$|background|background-color|background-image|background-size|background-position|background-repeat|background-clip|-webkit-background-clip|background-attachment|border|border-color|border-radius|border-top|border-bottom|border-left|border-right|border-block|border-inline|box-shadow|text-shadow|fill|stroke|stroke-width|stroke-dasharray|stroke-linecap|stroke-linejoin|opacity|filter|backdrop-filter|color-scheme|caret-color|outline)/

const keyframes = new Map()
const out = []

for (const file of files) {
  const source = git(['show', `${COMMIT}:${file}`])
  const isVue = file.endsWith('.vue')
  for (const block of styleBlocks(source, isVue)) {
    if (!block.trim()) continue
    let root
    try {
      root = postcss.parse(block)
    } catch (err) {
      console.error(`PARSE FAIL ${file}: ${err.message}`)
      continue
    }
    root.walkAtRules((at) => {
      if (at.name === 'keyframes' || at.name === '-webkit-keyframes') {
        keyframes.set(at.params, at.toString())
        at.remove()
      }
      if (at.name === 'media' && /print/.test(at.params)) at.remove()
      if (at.name === 'font-face' || at.name === 'import') at.remove()
    })
    root.walkRules((rule) => {
      const scoped = rule.selectors
        .map(scopeSelector)
        .filter(Boolean)
      rule.selectors = scoped
      rule.each((decl) => {
        if (decl.type !== 'decl') return
        if (!KEEP.test(decl.prop)) decl.remove()
      })
      if (rule.nodes.length === 0) rule.remove()
    })
    out.push(root.toString())
  }
}

const oldGlobal = git(['show', `${COMMIT}:frontend/src/styles/global.css`])
const rootMatch = oldGlobal.match(/:root\s*\{[\s\S]*?\n\}/)
const rootVars = rootMatch ? rootMatch[0].replace(/^:root/, `${PREFIX},\n:root:not(.dark)`) : ''

// keep light :root untouched; only dark values
const darkVars = rootVars.replace(/,\s*\n:root:not\(\.dark\)/, '')

const header = `/* Dark theme overrides.\n * Generated from git commit ${COMMIT} (pre-light-theme baseline).\n * Every rule is scoped to html.dark[data-theme="dark"] so the light theme is untouched.\n */\n`

const body = [
  header,
  darkVars.replace(':root', PREFIX),
  '',
  [...keyframes.values()].join('\n\n'),
  '',
  out.join('\n')
].join('\n')

writeFileSync(OUT, body.replace(/\n{3,}/g, '\n\n'), 'utf8')
console.log('written', OUT, 'chars', body.length)
