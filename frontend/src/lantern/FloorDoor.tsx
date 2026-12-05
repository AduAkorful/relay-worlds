/** A cleared floor: its door swings open on the light below before the next floor. */
export function FloorDoor({ floor, last }: { floor: number; last: boolean }) {
  return (
    <div className="floor-door" role="status">
      <span className="floor-door-frame" aria-hidden="true"><span className="floor-door-leaf" /></span>
      <b>Floor {floor} cleared</b>
      <small>{last ? "The way to the vault is open." : `The stair goes down to floor ${floor + 1}. The seats swap.`}</small>
    </div>
  );
}
