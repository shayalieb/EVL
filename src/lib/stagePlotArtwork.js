// Fit the actual equipment bounding box inside the viewport from a selected
// direction. This includes the top of flown arrays, truss and risers.
export function fitStageCamera(T, bounds, direction, verticalFov, aspect) {
  const target = bounds.getCenter(new T.Vector3());
  const right = new T.Vector3(0, 1, 0).cross(direction).normalize();
  const up = direction.clone().cross(right).normalize();
  const tanY = Math.tan(verticalFov * Math.PI / 360);
  const tanX = tanY * Math.max(aspect, 0.1);
  let distance = 0;
  for (const x of [bounds.min.x, bounds.max.x]) {
    for (const y of [bounds.min.y, bounds.max.y]) {
      for (const z of [bounds.min.z, bounds.max.z]) {
        const corner = new T.Vector3(x, y, z).sub(target);
        const projected = Math.max(Math.abs(corner.dot(right)) / tanX, Math.abs(corner.dot(up)) / tanY);
        distance = Math.max(distance, corner.dot(direction) + projected * 1.12);
      }
    }
  }
  return { target, position: target.clone().addScaledVector(direction, Math.max(distance, 1)) };
}

// Fit the view from a standing audience member's eye height while keeping the
// entire scene visible, even when the truss is high above the stage.
export function fitAudienceCamera(T, bounds, angle, verticalFov, aspect, eyeHeight) {
  const centerY = (bounds.min.y + bounds.max.y) / 2;
  const heightDelta = eyeHeight - centerY;
  let elevation = 0;
  let framed;
  for (let i = 0; i < 8; i += 1) {
    const direction = new T.Vector3(Math.sin(angle) * Math.cos(elevation), Math.sin(elevation), Math.cos(angle) * Math.cos(elevation));
    framed = fitStageCamera(T, bounds, direction, verticalFov, aspect);
    const distance = framed.position.distanceTo(framed.target);
    const next = Math.asin(Math.max(-0.85, Math.min(0.85, heightDelta / distance)));
    if (Math.abs(next - elevation) < 0.0001) break;
    elevation = next;
  }
  framed.position.y = eyeHeight;
  return framed;
}
