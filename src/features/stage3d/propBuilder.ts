import * as THREE from 'three';
import type { Prop3DObject } from '@/core/model';

function mat(color: string, roughness = 0.65, metalness = 0.1): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness,
    metalness,
  });
}

function addBox(
  parent: THREE.Group,
  w: number,
  h: number,
  d: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

function addCyl(
  parent: THREE.Group,
  rt: number,
  rb: number,
  h: number,
  x: number,
  y: number,
  z: number,
  material: THREE.Material,
  segs = 14,
): THREE.Mesh {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, segs), material);
  m.position.set(x, y, z);
  m.castShadow = true;
  m.receiveShadow = true;
  parent.add(m);
  return m;
}

/**
 * Builds all 21 procedural film props & set pieces grounded at y = 0,
 * with shadow casting and live primary/secondary color recoloring.
 */
export function buildProp3DMesh(data: Prop3DObject): THREE.Group {
  const group = new THREE.Group();
  group.name = data.id;
  group.userData = { objectId: data.id, kind: 'prop', propType: data.propType };

  const primary = mat(data.primaryColor, 0.62, 0.12);
  const secondary = mat(data.secondaryColor, 0.55, 0.2);

  switch (data.propType) {
    case 'chair': {
      addBox(group, 0.48, 0.06, 0.48, 0, 0.46, 0, primary);
      addBox(group, 0.48, 0.48, 0.06, 0, 0.72, -0.21, primary);
      for (const sx of [-0.2, 0.2]) {
        for (const sz of [-0.2, 0.2]) {
          addBox(group, 0.05, 0.46, 0.05, sx, 0.23, sz, secondary);
        }
      }
      break;
    }
    case 'table': {
      addBox(group, 1.5, 0.08, 0.9, 0, 0.76, 0, primary);
      for (const sx of [-0.66, 0.66]) {
        for (const sz of [-0.36, 0.36]) {
          addBox(group, 0.07, 0.76, 0.07, sx, 0.38, sz, secondary);
        }
      }
      break;
    }
    case 'sofa': {
      addBox(group, 2.0, 0.34, 0.88, 0, 0.24, 0, primary);
      addBox(group, 2.0, 0.52, 0.22, 0, 0.62, -0.34, primary);
      addBox(group, 0.22, 0.42, 0.88, -0.92, 0.42, 0, secondary);
      addBox(group, 0.22, 0.42, 0.88, 0.92, 0.42, 0, secondary);
      for (const sx of [-0.88, 0.88]) {
        for (const sz of [-0.36, 0.36]) {
          addBox(group, 0.08, 0.08, 0.08, sx, 0.04, sz, secondary);
        }
      }
      break;
    }
    case 'desk': {
      addBox(group, 1.6, 0.07, 0.78, 0, 0.76, 0, primary);
      addBox(group, 0.45, 0.73, 0.72, 0.52, 0.365, 0, secondary);
      addBox(group, 0.07, 0.73, 0.72, -0.72, 0.365, 0, secondary);
      break;
    }
    case 'bed': {
      addBox(group, 1.6, 0.32, 2.1, 0, 0.22, 0, secondary);
      addBox(group, 1.54, 0.22, 1.65, 0, 0.46, 0.16, primary);
      addBox(group, 1.6, 0.88, 0.12, 0, 0.44, -1.02, secondary);
      addBox(group, 0.56, 0.14, 0.34, -0.38, 0.46, -0.72, mat('#f8fafc', 0.8, 0));
      addBox(group, 0.56, 0.14, 0.34, 0.38, 0.46, -0.72, mat('#f8fafc', 0.8, 0));
      break;
    }
    case 'lamp': {
      addCyl(group, 0.22, 0.25, 0.05, 0, 0.025, 0, secondary);
      addCyl(group, 0.025, 0.03, 1.55, 0, 0.8, 0, secondary);
      const shade = new THREE.MeshStandardMaterial({
        color: new THREE.Color(data.primaryColor),
        emissive: new THREE.Color(data.primaryColor),
        emissiveIntensity: 0.35,
        roughness: 0.5,
      });
      addCyl(group, 0.16, 0.28, 0.34, 0, 1.66, 0, shade);
      break;
    }
    case 'wall': {
      addBox(group, 3.6, 2.8, 0.18, 0, 1.4, 0, primary);
      addBox(group, 3.62, 0.12, 0.21, 0, 0.06, 0, secondary);
      break;
    }
    case 'doorway': {
      addBox(group, 1.15, 2.8, 0.18, -1.18, 1.4, 0, primary);
      addBox(group, 1.15, 2.8, 0.18, 1.18, 1.4, 0, primary);
      addBox(group, 1.24, 0.65, 0.18, 0, 2.475, 0, primary);
      addBox(group, 0.1, 2.18, 0.22, -0.58, 1.09, 0, secondary);
      addBox(group, 0.1, 2.18, 0.22, 0.58, 1.09, 0, secondary);
      addBox(group, 1.26, 0.1, 0.22, 0, 2.18, 0, secondary);
      break;
    }
    case 'window-wall': {
      addBox(group, 3.6, 0.9, 0.18, 0, 0.45, 0, primary);
      addBox(group, 3.6, 0.6, 0.18, 0, 2.5, 0, primary);
      addBox(group, 0.9, 1.3, 0.18, -1.35, 1.55, 0, primary);
      addBox(group, 0.9, 1.3, 0.18, 1.35, 1.55, 0, primary);
      const glass = new THREE.MeshStandardMaterial({
        color: new THREE.Color(data.secondaryColor),
        transparent: true,
        opacity: 0.35,
        roughness: 0.15,
        metalness: 0.2,
      });
      addBox(group, 1.78, 1.28, 0.04, 0, 1.55, 0, glass);
      addBox(group, 0.06, 1.3, 0.1, 0, 1.55, 0, secondary);
      addBox(group, 1.8, 0.06, 0.1, 0, 1.55, 0, secondary);
      break;
    }
    case 'stairs': {
      const steps = 6;
      for (let i = 0; i < steps; i++) {
        const h = (i + 1) * 0.22;
        addBox(group, 1.4, h, 0.32, 0, h / 2, i * 0.32 - 0.8, i % 2 === 0 ? primary : secondary);
      }
      break;
    }
    case 'pillar': {
      addBox(group, 0.6, 0.16, 0.6, 0, 0.08, 0, secondary);
      addCyl(group, 0.22, 0.24, 2.5, 0, 1.4, 0, primary, 18);
      addBox(group, 0.6, 0.16, 0.6, 0, 2.72, 0, secondary);
      break;
    }
    case 'car': {
      // Lower chassis
      addBox(group, 1.85, 0.56, 4.1, 0, 0.58, 0, primary);
      // Cabin
      addBox(group, 1.62, 0.52, 2.0, 0, 1.1, -0.15, primary);
      // Windshield & rear glass
      const winMat = mat('#38bdf8', 0.15, 0.4);
      addBox(group, 1.56, 0.42, 2.04, 0, 1.1, -0.15, winMat);
      // Headlights
      const lightMat = new THREE.MeshStandardMaterial({
        color: '#fef08a',
        emissive: '#facc15',
        emissiveIntensity: 0.7,
      });
      addBox(group, 0.34, 0.16, 0.06, -0.62, 0.64, 2.05, lightMat);
      addBox(group, 0.34, 0.16, 0.06, 0.62, 0.64, 2.05, lightMat);
      // 4 wheels
      for (const sx of [-0.94, 0.94]) {
        for (const sz of [-1.25, 1.25]) {
          const wheel = addCyl(group, 0.34, 0.34, 0.24, sx, 0.34, sz, secondary, 18);
          wheel.rotation.z = Math.PI / 2;
        }
      }
      break;
    }
    case 'tree': {
      addCyl(group, 0.16, 0.24, 1.6, 0, 0.8, 0, secondary, 12);
      const canopy1 = new THREE.Mesh(new THREE.ConeGeometry(1.15, 1.8, 10), primary);
      canopy1.position.set(0, 2.1, 0);
      canopy1.castShadow = true;
      canopy1.receiveShadow = true;
      group.add(canopy1);
      const canopy2 = new THREE.Mesh(new THREE.ConeGeometry(0.85, 1.4, 10), primary);
      canopy2.position.set(0, 3.0, 0);
      canopy2.castShadow = true;
      canopy2.receiveShadow = true;
      group.add(canopy2);
      break;
    }
    case 'streetlamp': {
      addCyl(group, 0.16, 0.2, 0.22, 0, 0.11, 0, primary);
      addCyl(group, 0.05, 0.075, 3.8, 0, 2.0, 0, primary);
      addBox(group, 0.72, 0.07, 0.07, 0.34, 3.88, 0, primary);
      const bulb = new THREE.MeshStandardMaterial({
        color: new THREE.Color(data.secondaryColor),
        emissive: new THREE.Color(data.secondaryColor),
        emissiveIntensity: 0.9,
      });
      addBox(group, 0.28, 0.12, 0.18, 0.64, 3.8, 0, bulb);
      break;
    }
    case 'crate': {
      addBox(group, 0.82, 0.82, 0.82, 0, 0.41, 0, primary);
      addBox(group, 0.86, 0.08, 0.86, 0, 0.78, 0, secondary);
      addBox(group, 0.86, 0.08, 0.86, 0, 0.04, 0, secondary);
      break;
    }
    case 'barrel': {
      addCyl(group, 0.34, 0.34, 0.95, 0, 0.475, 0, primary, 18);
      addCyl(group, 0.36, 0.36, 0.06, 0, 0.22, 0, secondary, 18);
      addCyl(group, 0.36, 0.36, 0.06, 0, 0.72, 0, secondary, 18);
      break;
    }
    case 'cinema-camera': {
      // Tripod legs
      for (const a of [0, (Math.PI * 2) / 3, (Math.PI * 4) / 3]) {
        const leg = addCyl(group, 0.02, 0.02, 1.32, Math.sin(a) * 0.28, 0.62, Math.cos(a) * 0.28, secondary, 8);
        leg.rotation.z = Math.sin(a) * 0.28;
        leg.rotation.x = -Math.cos(a) * 0.28;
      }
      // Camera body + matte box + top handle
      addBox(group, 0.26, 0.24, 0.44, 0, 1.38, 0, primary);
      const lens = addCyl(group, 0.085, 0.07, 0.24, 0, 1.38, 0.32, secondary, 14);
      lens.rotation.x = Math.PI / 2;
      addBox(group, 0.26, 0.18, 0.08, 0, 1.38, 0.46, primary);
      addBox(group, 0.06, 0.06, 0.3, 0, 1.56, 0, secondary);
      break;
    }
    case 'studio-light': {
      // C-Stand base + pole + glowing softbox
      addCyl(group, 0.025, 0.03, 1.9, 0, 0.95, 0, primary, 10);
      addBox(group, 0.7, 0.04, 0.05, 0, 0.02, 0, primary);
      addBox(group, 0.05, 0.04, 0.7, 0, 0.02, 0, primary);
      addBox(group, 0.62, 0.46, 0.24, 0, 1.95, 0, primary);
      const diffuser = new THREE.MeshStandardMaterial({
        color: new THREE.Color(data.secondaryColor),
        emissive: new THREE.Color(data.secondaryColor),
        emissiveIntensity: 0.85,
        roughness: 0.2,
      });
      addBox(group, 0.56, 0.40, 0.04, 0, 1.95, 0.13, diffuser);
      break;
    }
    case 'clapperboard': {
      addBox(group, 0.34, 0.26, 0.03, 0, 0.13, 0, primary);
      const bar = addBox(group, 0.34, 0.06, 0.035, 0, 0.29, 0, secondary);
      bar.rotation.z = 0.22;
      break;
    }
    case 'laptop': {
      addBox(group, 0.36, 0.02, 0.24, 0, 0.01, 0, primary);
      const screen = addBox(group, 0.36, 0.23, 0.018, 0, 0.125, -0.11, primary);
      screen.rotation.x = -0.18;
      const glow = new THREE.MeshStandardMaterial({
        color: new THREE.Color(data.secondaryColor),
        emissive: new THREE.Color(data.secondaryColor),
        emissiveIntensity: 0.45,
      });
      const lcd = addBox(group, 0.33, 0.20, 0.008, 0, 0.125, -0.10, glow);
      lcd.rotation.x = -0.18;
      break;
    }
    case 'briefcase': {
      addBox(group, 0.46, 0.34, 0.12, 0, 0.17, 0, primary);
      addBox(group, 0.14, 0.05, 0.04, 0, 0.365, 0, secondary);
      addBox(group, 0.05, 0.04, 0.13, -0.12, 0.32, 0, secondary);
      addBox(group, 0.05, 0.04, 0.13, 0.12, 0.32, 0, secondary);
      break;
    }
  }

  group.position.set(data.position[0], data.position[1], data.position[2]);
  group.rotation.set(data.rotation[0], data.rotation[1], data.rotation[2]);
  group.scale.set(data.scale[0], data.scale[1], data.scale[2]);
  group.visible = data.visible;

  return group;
}
