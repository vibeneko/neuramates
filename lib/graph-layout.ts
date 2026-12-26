export type Point = {x:number; y:number};
export type Anchor = Point & { name:string; rx:number; ry:number };
export type Route = ReturnType<typeof route>;

export function hiveSlots(groups:number) {
  // Flat-topped cells. Keep the coordinator between the first four threads.
  const slots = [{x:0,y:0}];
  for (let i=0; i<groups; i++) {
    if (groups===1) slots.push({x:168.5, y:-97.5});
    else if (i<4) slots.push({x:i%2 ? 168.5 : -168.5, y:i<2 ? -97.5 : 97.5});
    else if(i===4) slots.push({x:0,y:-195});
    else {
      const k=i-5;
      slots.push({x:[0,-168.5,168.5][k%3], y:195*(1+Math.floor(k/3))+(k%3 ? 97.5 : 0)});
    }
  }
  const left=Math.min(...slots.map(p=>p.x))-112, top=Math.min(...slots.map(p=>p.y))-98;
  const width=Math.max(...slots.map(p=>p.x))+112-left;
  const height=Math.max(...slots.map(p=>p.y))+98-top;
  return {width,height,slots:slots.map(p=>({x:p.x-left,y:p.y-top}))};
}

export function mentionSlots(names:string[], small:boolean) {
  const count=names.length;
  const width=small ? 460 : 768;
  const ring=count<=(small ? 8 : 12);
  const cols=small?3:5;
  const height=ring ? (small ? 382 : 370) : Math.ceil(count/cols)*86+14;
  const nodes:Anchor[]=names.map((name,i)=>{
    let x=width/2, y=height/2;
    if (!ring) {
      const row=Math.floor(i/cols);
      const used=Math.min(cols,count-row*cols);
      x+=((i%cols)-(used-1)/2)*(width/cols);
      y=50+row*86;
    } else if(count>1) {
      const a=2*Math.PI*i/count;
      x+=Math.sin(a)*(width/2-(small?65:86));
      y-=Math.cos(a)*(height/2-23);
    }
    return {name,x,y,rx:Math.min(small?54:71,Math.max(40,(small?18:22)+name.length*(small?3.3:4))),ry:14.5};
  });
  return {width,height,nodes};
}

export function at(a:Point,c:Point,b:Point,t:number) {
  const u=1-t;
  return {x:u*u*a.x+2*t*u*c.x+t*t*b.x, y:u*u*a.y+2*t*u*c.y+t*t*b.y};
}

function trim(node:Anchor,c:Point,hive:boolean) {
  const dx=c.x-node.x,dy=c.y-node.y;
  const len=Math.hypot(dx,dy)||1;
  // Intersect a round bee or a pill with the tangent at its end of the curve.
  let reach=node.rx;
  if(!hive) {
    const straight=node.rx-node.ry;
    const sx=Math.abs(dx/len), sy=Math.abs(dy/len);
    reach=sy*straight>=node.ry*sx ? node.ry/sy :
      straight*sx+Math.sqrt(Math.max(0,node.ry**2-(straight*sy)**2));
  }
  const s=Math.min(.88,(reach+2)/len);
  return {x:node.x+s*dx,y:node.y+s*dy};
}

export function route(a:Anchor,b:Anchor,hive:boolean,others:Anchor[]=[]) {
  const dx=b.x-a.x,dy=b.y-a.y,d=Math.hypot(dx,dy)||1;
  const turn=hive ? (dx<0&&dy>0?-1:1)*Math.min(36,.195*d) : Math.min(22,.105*d);
  const mid={x:(a.x+b.x)/2,y:(a.y+b.y)/2};
  const bend=(offset:number)=>({x:mid.x-dy/d*offset,y:mid.y+dx/d*offset});
  let c=bend(turn);
  // Short alternate arcs keep arrows legible near intervening pills.
  if(!hive && others.length<=20) {
    let best=Infinity;
    for(const amount of [turn,turn+46,-turn-52,turn+98]) {
      const trial=bend(amount);
      let score=Math.abs(amount);
      for(const n of others) {
        if(n===a || n===b) continue;
        for(let i=1;i<16;i++){
          const p=at(a,trial,b,i/16);
          if(Math.abs(n.x-p.x)<n.rx+3 && Math.abs(n.y-p.y)<n.ry+4){score+=160;break}
        }
      }
      if(score<best){best=score;c=trial}
      if(score<100) break;
    }
  }
  const start=trim(a,c,hive),end=trim(b,c,hive);
  return {start,end,c, path:'M'+start.x+' '+start.y+' Q'+c.x+' '+c.y+' '+end.x+' '+end.y};
}

export function clipLabel(value:string,length:number) {
  const chars=Array.from(value);
  return chars.length>length ? chars.slice(0,Math.max(1,length-1)).join("")+"…" : value;
}

// ---------------------------------------------------------------------------
// Pixel Workshop Town floorplan & orthogonal corridor pathfinding
// ---------------------------------------------------------------------------

export type DoorSide = "top" | "bottom" | "left" | "right";
export type DeskSlot = { x: number; y: number; spriteH: number };
export type StudioRoom = {
  id: string;
  isHub: boolean;
  col: number;
  row: number;
  x: number;
  y: number;
  w: number;
  h: number;
  cx: number;
  cy: number;
  door: Point;
  doorSide: DoorSide;
  themeIndex: number;
  deskSlots: DeskSlot[];
};
export type CorridorRect = { x: number; y: number; w: number; h: number };
export type StudioLayout = {
  width: number;
  height: number;
  hub: StudioRoom;
  rooms: StudioRoom[];
  corridors: CorridorRect[];
  corridorGap: number;
  colGaps: number[];
  rowGaps: number[];
  spineX: number;
  spineY: number;
};

const ROOM_W = 264;
const HUB_W = 256;
const BASE_ROOM_H = 212;
const TALL_ROOM_H = 258;
const CORRIDOR_GAP = 48;
const OUTER_PAD = 24;
const CORRIDOR_W = 28;

function doorPointForSide(r: { x: number; y: number; w: number; h: number }, side: DoorSide): Point {
  if (side === "top") return { x: Math.round(r.x + r.w / 2), y: r.y };
  if (side === "bottom") return { x: Math.round(r.x + r.w / 2), y: r.y + r.h };
  if (side === "left") return { x: r.x, y: Math.round(r.y + r.h / 2) };
  return { x: r.x + r.w, y: Math.round(r.y + r.h / 2) };
}

function buildDeskSlots(
  rx: number,
  ry: number,
  rw: number,
  rh: number,
  count: number,
): DeskSlot[] {
  if (count <= 0) return [];
  const cols = count <= 3 ? count : count <= 9 ? 3 : 4;
  const rows = Math.ceil(count / cols);
  const spriteH = rows === 1 ? 62 : rows === 2 ? 48 : 38;

  // Reserve the top back wall (62px) for architectural paneling & pixel wall furniture.
  const padX = Math.max(36, cols === 1 ? 48 : cols === 2 ? 54 : 40);
  const usableTop = ry + (rows === 1 ? 128 : 98);
  const usableBottom = ry + rh - Math.max(32, Math.round(spriteH * 0.52));
  const usableLeft = rx + padX;
  const usableRight = rx + rw - padX;
  const spanX = Math.max(0, usableRight - usableLeft);
  const spanY = Math.max(0, usableBottom - usableTop);

  const slots: DeskSlot[] = [];
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const inRow = Math.min(cols, count - row * cols);
    const colIdx = i % cols;
    const x = inRow === 1
      ? rx + rw / 2
      : usableLeft + (spanX * colIdx) / (cols - 1) + ((cols - inRow) * spanX) / (2 * (cols - 1));
    const y = rows === 1
      ? (usableTop + usableBottom) / 2
      : usableTop + (spanY * row) / (rows - 1);
    slots.push({
      x: Math.round(x),
      y: Math.round(y),
      spriteH,
    });
  }
  return slots;
}

function roomGridCoords(count: number): { hub: [number, number]; rooms: [number, number][] } {
  if (count <= 0) return { hub: [0, 0], rooms: [] };
  if (count === 1) return { hub: [0, 0], rooms: [[1, 0]] };
  if (count === 2) return { hub: [1, 0], rooms: [[0, 0], [2, 0]] };

  // Symmetric 3-column town layout centered around the Coordinator hub at (1, 1).
  // Matches: 4 wings around hub, 5 adds north hall, 6 adds south hall, 7+ expands cleanly.
  const hub: [number, number] = [1, 1];
  const ring: [number, number][] = [
    [0, 0], [2, 0],
    [0, 1], [2, 1],
    [1, 0], [1, 2],
    [0, 2], [2, 2],
  ];
  const rooms: [number, number][] = [];
  for (let i = 0; i < count; i++) {
    if (i < ring.length) {
      rooms.push(ring[i]);
    } else {
      const extra = i - ring.length;
      rooms.push([extra % 3, 3 + Math.floor(extra / 3)]);
    }
  }
  return { hub, rooms };
}

export function studioLayout(groups: Array<{ id: string; memberCount: number }>): StudioLayout {
  const placed = roomGridCoords(groups.length);
  const allCells: Array<{ col: number; row: number; isHub: boolean; count: number; id: string; themeIndex: number }> = [
    { col: placed.hub[0], row: placed.hub[1], isHub: true, count: 1, id: "__hub__", themeIndex: -1 },
    ...groups.map((g, i) => ({
      col: placed.rooms[i][0],
      row: placed.rooms[i][1],
      isHub: false,
      count: g.memberCount,
      id: g.id,
      themeIndex: i,
    })),
  ];

  const minCol = Math.min(...allCells.map((c) => c.col));
  const maxCol = Math.max(...allCells.map((c) => c.col));
  const minRow = Math.min(...allCells.map((c) => c.row));
  const maxRow = Math.max(...allCells.map((c) => c.row));
  const numCols = maxCol - minCol + 1;
  const numRows = maxRow - minRow + 1;

  const colWidths = new Array<number>(numCols).fill(ROOM_W);
  const rowHeights = new Array<number>(numRows).fill(BASE_ROOM_H);
  for (const c of allCells) {
    const gc = c.col - minCol;
    const gr = c.row - minRow;
    if (c.isHub) colWidths[gc] = Math.max(colWidths[gc], HUB_W);
    if (c.count > 6) rowHeights[gr] = TALL_ROOM_H;
  }

  const colXs: number[] = [];
  const colGaps: number[] = [];
  let cx = OUTER_PAD;
  for (let c = 0; c < numCols; c++) {
    colXs.push(cx);
    cx += colWidths[c];
    if (c < numCols - 1) {
      colGaps.push(Math.round(cx + CORRIDOR_GAP / 2));
      cx += CORRIDOR_GAP;
    }
  }
  const width = cx + OUTER_PAD;

  const rowYs: number[] = [];
  const rowGaps: number[] = [];
  let cy = OUTER_PAD;
  for (let r = 0; r < numRows; r++) {
    rowYs.push(cy);
    cy += rowHeights[r];
    if (r < numRows - 1) {
      rowGaps.push(Math.round(cy + CORRIDOR_GAP / 2));
      cy += CORRIDOR_GAP;
    }
  }
  const height = cy + OUTER_PAD;

  const hubGridCol = placed.hub[0] - minCol;
  const hubGridRow = placed.hub[1] - minRow;
  const hubCenterX = colXs[hubGridCol] + colWidths[hubGridCol] / 2;
  const hubCenterY = rowYs[hubGridRow] + rowHeights[hubGridRow] / 2;

  const builtRooms: StudioRoom[] = allCells.map((c) => {
    const gc = c.col - minCol;
    const gr = c.row - minRow;
    const x = colXs[gc];
    const y = rowYs[gr];
    const w = colWidths[gc];
    const h = rowHeights[gr];
    const rcx = Math.round(x + w / 2);
    const rcy = Math.round(y + h / 2);

    let doorSide: DoorSide = "bottom";
    if (c.isHub) {
      doorSide = "bottom";
    } else if (gr < hubGridRow) {
      doorSide = "bottom";
    } else if (gr > hubGridRow) {
      doorSide = "top";
    } else if (gc < hubGridCol) {
      doorSide = "right";
    } else {
      doorSide = "left";
    }

    const door = doorPointForSide({ x, y, w, h }, doorSide);
    const deskSlots = c.isHub
      ? [{ x: rcx, y: Math.round(y + h * 0.66), spriteH: 66 }]
      : buildDeskSlots(x, y, w, h, c.count);

    return {
      id: c.id,
      isHub: c.isHub,
      col: gc,
      row: gr,
      x,
      y,
      w,
      h,
      cx: rcx,
      cy: rcy,
      door,
      doorSide,
      themeIndex: c.themeIndex,
      deskSlots,
    };
  });

  const hub = builtRooms[0];
  const rooms = builtRooms.slice(1);
  const spineX = Math.round(hubCenterX);
  const spineY = Math.round(hubCenterY);

  // Build clean orthogonal hallway rectangles connecting every room door to the central spine.
  const corridors: CorridorRect[] = [];
  const half = Math.round(CORRIDOR_W / 2);
  const addH = (x1: number, x2: number, y: number) => {
    const lo = Math.min(x1, x2);
    const hi = Math.max(x1, x2);
    if (hi - lo > 0) corridors.push({ x: Math.round(lo - half), y: Math.round(y - half), w: Math.round(hi - lo + CORRIDOR_W), h: CORRIDOR_W });
  };
  const addV = (y1: number, y2: number, x: number) => {
    const lo = Math.min(y1, y2);
    const hi = Math.max(y1, y2);
    if (hi - lo > 0) corridors.push({ x: Math.round(x - half), y: Math.round(lo - half), w: CORRIDOR_W, h: Math.round(hi - lo + CORRIDOR_W) });
  };

  for (const r of rooms) {
    if (r.doorSide === "right") {
      // Connects horizontally through the gap to the hub row spine.
      const corridorY = Math.round(r.y + r.h / 2);
      const targetX = colGaps[r.col] ?? spineX;
      addH(r.door.x, targetX, corridorY);
      if (r.row === hub.row) {
        addH(targetX, hub.x, hub.cy);
      } else {
        addV(corridorY, spineY, targetX);
      }
    } else if (r.doorSide === "left") {
      const corridorY = Math.round(r.y + r.h / 2);
      const targetX = colGaps[r.col - 1] ?? spineX;
      addH(targetX, r.door.x, corridorY);
      if (r.row === hub.row) {
        addH(hub.x + hub.w, targetX, hub.cy);
      } else {
        addV(corridorY, spineY, targetX);
      }
    } else if (r.doorSide === "bottom") {
      const gapY = rowGaps[r.row] ?? Math.round(r.y + r.h + CORRIDOR_GAP / 2);
      addV(r.door.y, gapY, r.door.x);
      addH(r.door.x, spineX, gapY);
      if (r.row === hub.row - 1) {
        addV(gapY, hub.y, spineX);
      }
    } else {
      const gapY = rowGaps[r.row - 1] ?? Math.round(r.y - CORRIDOR_GAP / 2);
      addV(gapY, r.door.y, r.door.x);
      addH(r.door.x, spineX, gapY);
      if (r.row === hub.row + 1) {
        addV(hub.y + hub.h, gapY, spineX);
      } else if (r.row > hub.row + 1 && rowGaps.length > 0) {
        // Connect deeper south rows up through the closest left/right vertical corridor lane.
        const laneX = colGaps.length > 0 ? (r.col === 0 ? colGaps[0] : colGaps[colGaps.length - 1]) : spineX;
        addH(r.door.x, laneX, gapY);
        const upperGapY = rowGaps[hub.row] ?? spineY;
        addV(upperGapY, gapY, laneX);
      }
    }
  }

  return {
    width,
    height,
    hub,
    rooms,
    corridors,
    corridorGap: CORRIDOR_GAP,
    colGaps,
    rowGaps,
    spineX,
    spineY,
  };
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, v));
}

function dedupePoints(raw: Point[]): Point[] {
  const out: Point[] = [];
  for (const p of raw) {
    const pt = { x: Math.round(p.x * 10) / 10, y: Math.round(p.y * 10) / 10 };
    const prev = out[out.length - 1];
    if (!prev || Math.hypot(pt.x - prev.x, pt.y - prev.y) > 0.5) {
      out.push(pt);
    }
  }
  return out;
}

function hubDoorTowards(hub: StudioRoom, target: Point): { point: Point; side: DoorSide } {
  const dx = target.x - hub.cx;
  const dy = target.y - hub.cy;
  let side: DoorSide;
  if (Math.abs(dy) >= Math.abs(dx) * 0.75) {
    side = dy < 0 ? "top" : "bottom";
  } else {
    side = dx < 0 ? "left" : "right";
  }
  return { point: doorPointForSide(hub, side), side };
}

function corridorStepOut(room: StudioRoom, side: DoorSide, layout: StudioLayout): Point {
  const pad = Math.round(layout.corridorGap / 2);
  if (side === "top") {
    const y = room.row > 0 ? layout.rowGaps[room.row - 1] ?? room.y - pad : room.y - pad;
    return { x: room.cx, y };
  }
  if (side === "bottom") {
    const y = layout.rowGaps[room.row] ?? room.y + room.h + pad;
    return { x: room.cx, y };
  }
  if (side === "left") {
    const x = room.col > 0 ? layout.colGaps[room.col - 1] ?? room.x - pad : room.x - pad;
    return { x, y: room.cy };
  }
  const x = layout.colGaps[room.col] ?? room.x + room.w + pad;
  return { x, y: room.cy };
}

export function corridorRoute(
  from: Point,
  fromRoom: StudioRoom,
  to: Point,
  toRoom: StudioRoom,
  layout: StudioLayout,
): { points: Point[]; path: string; length: number; meetingPoint: Point } {
  const offset = from.x < to.x ? -24 : 24;
  const meetingPoint: Point = {
    x: clamp(Math.round(to.x + offset), toRoom.x + 22, toRoom.x + toRoom.w - 22),
    y: clamp(Math.round(to.y + 4), toRoom.y + 46, toRoom.y + toRoom.h - 14),
  };

  let raw: Point[];
  if (fromRoom.id === toRoom.id) {
    const aisleY = clamp(
      Math.round(Math.max(from.y, meetingPoint.y) + 12),
      fromRoom.y + 52,
      fromRoom.y + fromRoom.h - 12,
    );
    raw = [
      from,
      { x: from.x, y: aisleY },
      { x: meetingPoint.x, y: aisleY },
      meetingPoint,
    ];
  } else {
    const fromExit = fromRoom.isHub
      ? hubDoorTowards(fromRoom, toRoom)
      : { point: fromRoom.door, side: fromRoom.doorSide };
    const toEnter = toRoom.isHub
      ? hubDoorTowards(toRoom, fromRoom)
      : { point: toRoom.door, side: toRoom.doorSide };

    const outA = corridorStepOut(fromRoom, fromExit.side, layout);
    const outB = corridorStepOut(toRoom, toEnter.side, layout);

    raw = [from, fromExit.point, outA];
    const horizontalA = fromExit.side === "top" || fromExit.side === "bottom";
    const horizontalB = toEnter.side === "top" || toEnter.side === "bottom";

    if (Math.abs(outA.x - outB.x) < 2 || Math.abs(outA.y - outB.y) < 2) {
      raw.push(outB);
    } else if (horizontalA && horizontalB) {
      // Connect via the central vertical hallway lane closest to midpoint.
      const laneX = layout.colGaps.length > 0
        ? layout.colGaps.reduce((best, g) =>
            Math.abs(g - (outA.x + outB.x) / 2) < Math.abs(best - (outA.x + outB.x) / 2) ? g : best,
          )
        : layout.spineX;
      raw.push({ x: laneX, y: outA.y }, { x: laneX, y: outB.y }, outB);
    } else if (horizontalA && !horizontalB) {
      raw.push({ x: outB.x, y: outA.y }, outB);
    } else if (!horizontalA && horizontalB) {
      raw.push({ x: outA.x, y: outB.y }, outB);
    } else {
      const laneY = layout.rowGaps.length > 0
        ? layout.rowGaps.reduce((best, g) =>
            Math.abs(g - (outA.y + outB.y) / 2) < Math.abs(best - (outA.y + outB.y) / 2) ? g : best,
          )
        : layout.spineY;
      raw.push({ x: outA.x, y: laneY }, { x: outB.x, y: laneY }, outB);
    }
    raw.push(toEnter.point, meetingPoint);
  }

  const points = dedupePoints(raw);
  let length = 0;
  for (let i = 1; i < points.length; i++) {
    length += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  const path = points
    .map((p, i) => `${i === 0 ? "M" : "L"}${p.x} ${p.y}`)
    .join(" ");
  return { points, path, length, meetingPoint };
}

export function samplePolyline(
  points: Point[],
  t: number,
): { x: number; y: number; dx: number; dy: number; dist: number } {
  if (!points.length) return { x: 0, y: 0, dx: 0, dy: 0, dist: 0 };
  if (points.length === 1) return { x: points[0].x, y: points[0].y, dx: 0, dy: 0, dist: 0 };
  const clamped = clamp(t, 0, 1);
  let total = 0;
  const segs: number[] = [];
  for (let i = 1; i < points.length; i++) {
    const len = Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
    segs.push(len);
    total += len;
  }
  const target = clamped * total;
  let acc = 0;
  for (let i = 0; i < segs.length; i++) {
    const seg = segs[i];
    if (acc + seg >= target || i === segs.length - 1) {
      const a = points[i];
      const b = points[i + 1];
      const local = seg > 0 ? clamp((target - acc) / seg, 0, 1) : 1;
      return {
        x: a.x + (b.x - a.x) * local,
        y: a.y + (b.y - a.y) * local,
        dx: b.x - a.x,
        dy: b.y - a.y,
        dist: target,
      };
    }
    acc += seg;
  }
  const last = points[points.length - 1];
  return { x: last.x, y: last.y, dx: 0, dy: 0, dist: total };
}
