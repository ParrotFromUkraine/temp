// Geometry primitives for Garment CAD. All model coordinates are millimetres.
(() => {
  const Geometry = {
    round(value, precision = 0.1) {
      return Math.round(value / precision) * precision;
    },
    distance(a, b) {
      return Math.hypot(b.x - a.x, b.y - a.y);
    },
    midpoint(a, b) {
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    },
    pointToSegmentDistance(p, a, b) {
      const dx = b.x - a.x, dy = b.y - a.y;
      const length2 = dx * dx + dy * dy;
      if (!length2) return this.distance(p, a);
      const t = Math.max(0, Math.min(1, ((p.x-a.x)*dx + (p.y-a.y)*dy) / length2));
      return this.distance(p, { x: a.x + t*dx, y: a.y + t*dy });
    },
    polygonContains(point, points) {
      let inside = false;
      for (let i=0, j=points.length-1; i<points.length; j=i++) {
        const a=points[i], b=points[j];
        const crosses = ((a.y > point.y) !== (b.y > point.y)) &&
          (point.x < (b.x-a.x)*(point.y-a.y)/(b.y-a.y || 1e-12)+a.x);
        if (crosses) inside = !inside;
      }
      return inside;
    },
    polygonCentroid(points) {
      if (!points.length) return {x:0,y:0};
      return points.reduce((sum,p)=>({x:sum.x+p.x/points.length,y:sum.y+p.y/points.length}),{x:0,y:0});
    },
    translateObject(object, dx, dy) {
      const copy = structuredClone(object);
      if (copy.type === "point") { copy.x += dx; copy.y += dy; }
      if (copy.type === "line") {
        copy.a.x += dx; copy.a.y += dy;
        copy.b.x += dx; copy.b.y += dy;
      }
      if (copy.type === "polygon" || copy.type === "polyline") copy.points = copy.points.map(p=>({x:p.x+dx,y:p.y+dy}));
      if (copy.type === "rect" || copy.type === "dimension") {
        copy.a.x += dx; copy.a.y += dy; copy.b.x += dx; copy.b.y += dy;
      }
      if (copy.type === "circle") { copy.c.x += dx; copy.c.y += dy; }
      return copy;
    }
  };
  window.GarmentGeometry = Geometry;
})();
