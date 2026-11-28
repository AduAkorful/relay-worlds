import type { ListedRun } from "../chain/runs";
import { Baton, WorldScope } from "../worlds/context";
import { presentationFor } from "../worlds/registry";

export function RunRow({ row, name }: { row: ListedRun; name: string }) {
  const world = presentationFor(row.world);
  const summary = row.accepted ? label(row.tier) : "Waiting for a partner";
  const seat = row.seat === "a" ? "Player A" : "Player B";
  const body = (
    <>
      {world ? <Baton seed={row.id} size={16} state={row.accepted ? "yours" : "partner"} /> : <span />}
      <b>Run {row.id.padStart(3, "0")}</b>
      <span>{name}</span>
      <span className="run-row-stage">{summary}</span>
      <span>{seat}</span>
    </>
  );
  const link = <a className="run-row" href={`/w/${row.world}/run/${row.id}`}>{body}</a>;
  if (!world) return link;
  return <WorldScope world={{ ...world, name }} className="run-row-scope">{link}</WorldScope>;
}

function label(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}
