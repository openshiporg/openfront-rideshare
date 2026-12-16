process.env.TZ = 'America/New_York'
const fs=require('node:fs'),strip=require('node:module').stripTypeScriptTypes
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
