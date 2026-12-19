export const controlRoles = ["primary", "secondary", "neutral", "warning", "destructive", "link", "icon"] as const;
export type ControlRole = typeof controlRoles[number];
export const controlSizes = ["standard", "compact", "touch"] as const;
export type ControlSize = typeof controlSizes[number];

export function controlClass(role: ControlRole, size: ControlSize = "standard") {
  return `control control-${role} control-${size}`;
}

export const controlContract = Object.freeze({
  minimumTouchTarget: 44,
  standardHeight: 44,
  compactHeight: 38,
  roles: controlRoles,
  sizes: controlSizes,
});