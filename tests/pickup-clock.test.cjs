process.env.TZ = 'America/New_York'
const fs = require('node:fs')
const ts = require('typescript')
function strip(source) {
  const { outputText, diagnostics } = ts.transpileModule(source, {
    fileName: 'pickup-clock.ts', reportDiagnostics: true,
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.None },
  })
  if (diagnostics.length) throw new Error(ts.flattenDiagnosticMessageText(diagnostics[0].messageText, '\n'))
  return outputText
}
const read=f=>fs.readFileSync(process.cwd()+'/features/storefront/'+f,'utf8')
const flow=read('domain/riderFlow.ts'),panel=read('components/WhenPanel.tsx'),fmt=read('lib/format.ts')
const code=flow.slice(flow.indexOf('export function earliestScheduled'),flow.indexOf('\n}',flow.indexOf('export function earliestScheduled'))+2)+'\n'+fmt.slice(fmt.indexOf('export const clock'),fmt.indexOf('export const minutes'))+'\nfunction slots(startDate: Date,earliest: Date){const days=[startDate],day=0;'+panel.split('const slots = useMemo(() => {')[1].split('}, [days')[0]+'}'
const {earliestScheduled,clock,slots}=Function(strip(code.replaceAll('export ',''))+';return {earliestScheduled,clock,slots}')()
function check(ok,name){console.log(name,ok?'PASS':'FAIL');if(!ok)process.exitCode=1}
const early=t=>earliestScheduled(new Date(t),15)
check(early('2026-06-01T12:00:01').getTime()>=Date.parse('2026-06-01T12:15:01'),'full lead time')
check(early('2026-06-01T12:00:00').getTime()===Date.parse('2026-06-01T12:15:00'),'exact boundary')
function day(s,first=s){return slots(new Date(s),new Date(first))}
const fall='2026-11-01T00:00', late='2026-11-01T01:10:00-05:00'
check(early(late).toISOString()==='2026-11-01T06:25:00.000Z','elapsed lead during second hour')
check(day(fall,late).every(t=>+t>=Date.parse(late)),'no past slots')
const all=day(fall)
check(new Set(all.map(Number)).size===100&&all.length===100,'25 hour day unique instants')
check(new Set(all.map(clock)).size===100,'distinguishable local times')
check(day('2026-03-08T00:00').length===92,'23 hour day')
check(day('2026-06-01T00:00','2026-06-01T23:55').length===0,'no next-day slot on previous day')

// Exercise the actual TSX handlers, not a copy of the time comparison. Supply
// in-memory hooks and an element tree so no browser or added dependency is needed.
const compile = (source, imports, DateImpl) => {
  const { outputText } = ts.transpileModule(source, { fileName: 'panel.tsx', compilerOptions: {
    target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX,
  } })
  const exports = {}
  Function('exports', 'require', 'Date', outputText)(exports, name => {
    if (!(name in imports)) throw Error(`Unexpected import: ${name}`)
    return imports[name]
  }, DateImpl)
  return exports
}
function picker(start, leadMinutes, when = null) {
  let current = Date.parse(start), cursor = 0
  class Clock extends Date {
    constructor(...args) { super(...(args.length ? args : [current])) }
    static now() { return current }
  }
  const state = [], accepted = []
  const hooks = {
    useMemo: fn => fn(),
    useState(init) {
      const i = cursor++
      if (!(i in state)) state[i] = typeof init === 'function' ? init() : init
      return [state[i], value => { state[i] = value }]
    },
  }
  const element = (type, props) => ({type, props})
  const { WhenPanel } = compile(panel, {
    react: hooks, 'react/jsx-runtime': {jsx: element, jsxs: element},
    '../domain/riderFlow': { earliestScheduled },
    '../lib/format': compile(fmt, {'@/features/lib/currency': {}}, Clock),
    './ui': {Button: 'button', cx: () => ''},
  }, Clock)
  function render() {
    cursor = 0
    const tree = WhenPanel({when, leadMinutes, onDone: value => accepted.push(value), onCancel() {}})
    const nodes = []
    function visit(n) {
      if (Array.isArray(n)) return n.forEach(visit)
      if (!n?.props) return
      nodes.push(n.props)
      visit(n.props.children)
    }
    visit(tree)
    const group = label => nodes.find(n => n['aria-label'] === label).children.map(child =>
      child.type === 'li' ? child.props.children.props : child.props)
    return {confirm: nodes.find(n => n.size === 'lg'), times: group('Time'), days: group('Day'),
      status: nodes.find(n => n.role === 'status')?.children}
  }
  return {render, accepted, advance: ms => { current += ms }}
}
const noon = '2026-06-01T12:00:00'
const stale = picker(noon, 15)
const original = stale.render()
stale.advance(60000)
original.confirm.onClick()
const refreshed = stale.render()
check(!stale.accepted.length && refreshed.confirm.disabled && !!refreshed.status &&
  refreshed.times[0].children === clock(new Date('2026-06-01T12:30')) && !refreshed.times.some(t => t['aria-checked']), 'stale callback refreshes without accepting or substituting')
refreshed.days[1].onClick()
check(stale.render().confirm.disabled, 'changing day does not bypass reselection')
stale.render().days[0].onClick()
stale.render().times[0].onClick()
stale.render().confirm.onClick()
check(stale.accepted.length === 1 && stale.accepted[0] === new Date('2026-06-01T12:30').toISOString(), 'explicit fresh choice accepted exactly once')
const boundary = picker(noon, 30)
boundary.render().confirm.onClick()
check(boundary.accepted[0] === new Date('2026-06-01T12:30').toISOString(), 'configured lead equality allowed')
const short = picker(noon, 5)
const shortChoice = short.render()
short.advance(60000)
shortChoice.confirm.onClick()
check(short.accepted[0] === new Date('2026-06-01T12:15').toISOString(), 'suggestion floor does not raise server lead')
const expired = picker(noon, 0)
const expires = expired.render()
expired.advance(16 * 60000)
expires.confirm.onClick()
check(!expired.accepted.length && expired.render().confirm.disabled, 'past choice rejected at zero lead')
const rollover = picker('2026-06-01T23:30', 15)
const lateChoice = rollover.render()
rollover.advance(31 * 60000)
lateChoice.confirm.onClick()
check(!rollover.accepted.length && rollover.render().days[0].children[1].props.children === 2 && rollover.render().confirm.disabled, 'midnight refresh shifts days and requires selection')
const reopened = picker(noon, 15, new Date('2026-06-01T11:45').toISOString())
check(reopened.render().confirm.disabled && !!reopened.render().status, 'stale saved pickup not silently replaced')
