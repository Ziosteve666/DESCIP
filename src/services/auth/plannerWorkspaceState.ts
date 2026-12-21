type Identified = { id: string };
type Batch<T extends Identified> = Readonly<{ revision: number; rows: readonly T[] }>;
export type PlanningArea<T extends Identified> = Readonly<{
  base: Batch<T>|null;
  rows: readonly T[];
  comparison: Batch<T>|null;
  reload: boolean;
}>;
const PAGE_SIZE=12;
const canonical=(row:Identified)=>JSON.stringify(row,Object.keys(row).sort());
const sameRows=<T extends Identified>(a:readonly T[],b:readonly T[]) =>
  a.length===b.length&&a.every((row,index)=>canonical(row)===canonical(b[index]));

export function emptyPlanningArea<T extends Identified>():PlanningArea<T> {
  return {base:null,rows:[],comparison:null,reload:false};
}
const loaded=<T extends Identified>(batch:Batch<T>):PlanningArea<T> =>
  ({base:batch,rows:batch.rows,comparison:null,reload:false});
export function dirtyPlanning<T extends Identified>(area:PlanningArea<T>):boolean {
  return area.base!==null&&!sameRows(area.rows,area.base.rows);
}
export function canSavePlanning<T extends Identified>(area:PlanningArea<T>):boolean {
  return dirtyPlanning(area)&&!area.reload&&area.comparison===null;
}
export function replacePlanningRows<T extends Identified>(area:PlanningArea<T>,rows:readonly T[]):PlanningArea<T> {
  return area.base===null||area.reload ? area : {...area,rows};
}
export function receivePlanningRead<T extends Identified>(area:PlanningArea<T>,snapshot:Batch<T>):PlanningArea<T> {
  if (!dirtyPlanning(area)||sameRows(area.rows,snapshot.rows)) return loaded(snapshot);
  if (area.base!==null&&area.base.revision===snapshot.revision&&sameRows(area.base.rows,snapshot.rows)) {
    return {...area,base:snapshot,comparison:null,reload:false};
  }
  return {...area,comparison:snapshot,reload:true};
}
export function acceptPlanningComparison<T extends Identified>(area:PlanningArea<T>):PlanningArea<T> {
  return area.comparison===null?area:loaded(area.comparison);
}
export function requirePlanningReload<T extends Identified>(area:PlanningArea<T>):PlanningArea<T> {
  return {...area,reload:true};
}
export function commitPlanningRevision<T extends Identified>(area:PlanningArea<T>,revision:number):PlanningArea<T> {
  return loaded({revision,rows:area.rows});
}
export function planningPage<T>(rows:readonly T[],page:number) {
  const last=Math.max(0,Math.ceil(rows.length/PAGE_SIZE)-1);
  const current=Math.max(0,Math.min(last,Number.isInteger(page)?page:0));
  return {page:current,last,rows:rows.slice(current*PAGE_SIZE,(current+1)*PAGE_SIZE)};
}
export function planningDifference<T extends Identified>(a:readonly T[],b:readonly T[]):string[] {
  const before=new Map(a.map(row=>[row.id,canonical(row)]));
  const after=new Map(b.map(row=>[row.id,canonical(row)]));
  return [...new Set([...before.keys(),...after.keys()])].sort()
    .filter(id=>before.get(id)!==after.get(id));
}
