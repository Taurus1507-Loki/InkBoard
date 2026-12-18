import * as THREE from 'three';
import type { Character3DObject } from '@/core/model';

const DEG = Math.PI / 180;

function makeMat(color: string, roughness = 0.65, metalness = 0.05): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(color),
    roughness,
    metalness,
  });
}

function enableShadows(mesh: THREE.Mesh): THREE.Mesh {
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export function disposeObject3D(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof THREE.Mesh) {
      obj.geometry?.dispose();
      if (Array.isArray(obj.material)) {
        obj.material.forEach((m) => m.dispose());
      } else {
        obj.material?.dispose();
      }
    }
  });
}

/**
 * Builds an articulated 3D Man or Woman figure grounded at y = 0,
 * with swappable outfits (casual, dress, suit, jacket), hair styles,
 * live color customization, and posed joint angles.
 */
export function buildCharacter3DMesh(data: Character3DObject): THREE.Group {
  const root = new THREE.Group();
  root.name = data.id;
  root.userData = { objectId: data.id, kind: 'character' };

  const isWoman = data.bodyType === 'woman';
  const { joints, colors, outfit, hairStyle } = data;

  const skinMat = makeMat(colors.skin, 0.58, 0.02);
  const hairMat = makeMat(colors.hair, 0.72, 0.06);
  const topColor = outfit === 'dress' ? colors.dress : colors.top;
  const topMat = makeMat(topColor, 0.72, 0.04);
  const bottomMat = makeMat(outfit === 'dress' ? colors.dress : colors.bottom, 0.76, 0.04);
  const jacketMat = makeMat(colors.jacket, 0.62, 0.08);
  const shoeMat = makeMat(colors.shoes, 0.45, 0.12);
  const eyeMat = makeMat('#111827', 0.2, 0.1);

  // Body proportions (meters)
  const thighLen = isWoman ? 0.41 : 0.44;
  const shinLen = isWoman ? 0.40 : 0.43;
  const footH = 0.07;
  const standHipY = thighLen + shinLen + footH;
  // Lower hips gently when seated so character rests cleanly on chairs/sofas
  const maxLegLift = Math.max(
    0,
    Math.min(1, (-Math.min(joints.leftLegPitch, joints.rightLegPitch) - 35) / 55),
  );
  const hipY = standHipY - maxLegLift * 0.36;

  const shoulderHalf = isWoman ? 0.19 : 0.235;
  const hipHalf = isWoman ? 0.115 : 0.105;
  const torsoH = isWoman ? 0.46 : 0.50;
  const torsoW = isWoman ? 0.29 : 0.36;
  const torsoD = isWoman ? 0.17 : 0.20;
  const upperArmLen = isWoman ? 0.27 : 0.30;
  const forearmLen = isWoman ? 0.24 : 0.26;
  const limbR = isWoman ? 0.042 : 0.05;
  const legR = isWoman ? 0.062 : 0.07;

  // Pelvis / Hips root
  const hipsGroup = new THREE.Group();
  hipsGroup.position.set(0, hipY, 0);
  root.add(hipsGroup);

  const pelvis = enableShadows(
    new THREE.Mesh(
      new THREE.CylinderGeometry(torsoW * 0.42, hipHalf * 1.6, 0.15, 16),
      outfit === 'dress' ? topMat : bottomMat,
    ),
  );
  pelvis.scale.set(1, 1, 0.68);
  pelvis.position.set(0, 0.02, 0);
  hipsGroup.add(pelvis);

  // Dress skirt (flared A-line silhouette attached to hips)
  if (outfit === 'dress') {
    const skirtH = isWoman ? 0.54 : 0.48;
    const skirt = enableShadows(
      new THREE.Mesh(
        new THREE.CylinderGeometry(torsoW * 0.38, torsoW * 0.88, skirtH, 24),
        topMat,
      ),
    );
    skirt.scale.set(1, 1, 0.85);
    skirt.position.set(0, -skirtH / 2 + 0.05, 0);
    hipsGroup.add(skirt);
  }

  // Torso (bends forward/backward)
  const torsoGroup = new THREE.Group();
  torsoGroup.position.set(0, 0.08, 0);
  torsoGroup.rotation.x = joints.torsoBend * DEG;
  hipsGroup.add(torsoGroup);

  // Upper chest/waist sculpted silhouette
  const chestGeo = isWoman
    ? new THREE.CylinderGeometry(torsoW * 0.52, torsoW * 0.38, torsoH, 18)
    : new THREE.CylinderGeometry(torsoW * 0.56, torsoW * 0.45, torsoH, 18);
  const chest = enableShadows(new THREE.Mesh(chestGeo, topMat));
  chest.scale.set(1, 1, torsoD / (torsoW * 0.52));
  chest.position.set(0, torsoH / 2, 0);
  torsoGroup.add(chest);

  // Jacket / Suit coat overlay
  if (outfit === 'jacket' || outfit === 'suit') {
    const coat = enableShadows(
      new THREE.Mesh(
        new THREE.CylinderGeometry(torsoW * 0.60, torsoW * 0.50, torsoH + 0.10, 18),
        jacketMat,
      ),
    );
    coat.scale.set(1.03, 1, (torsoD / (torsoW * 0.52)) * 1.06);
    coat.position.set(0, torsoH / 2 - 0.03, -0.008);
    torsoGroup.add(coat);

    // Front V-shirt stripe / lapel accent
    const frontShirt = enableShadows(
      new THREE.Mesh(new THREE.BoxGeometry(0.085, torsoH * 0.72, 0.04), topMat),
    );
    frontShirt.position.set(0, torsoH * 0.52, torsoD * 0.48);
    torsoGroup.add(frontShirt);

    if (outfit === 'suit') {
      const tie = enableShadows(
        new THREE.Mesh(new THREE.ConeGeometry(0.025, 0.24, 6), makeMat(colors.dress, 0.5, 0.1)),
      );
      tie.rotation.z = Math.PI;
      tie.position.set(0, torsoH * 0.52, torsoD * 0.54);
      torsoGroup.add(tie);
    }
  }

  // Neck & Head
  const neck = enableShadows(
    new THREE.Mesh(new THREE.CylinderGeometry(0.048, 0.056, 0.10, 12), skinMat),
  );
  neck.position.set(0, torsoH + 0.04, 0);
  torsoGroup.add(neck);

  const headGroup = new THREE.Group();
  headGroup.position.set(0, torsoH + 0.09, 0);
  headGroup.rotation.order = 'YXZ';
  headGroup.rotation.y = joints.headYaw * DEG;
  headGroup.rotation.x = joints.headPitch * DEG;
  torsoGroup.add(headGroup);

  const headR = isWoman ? 0.105 : 0.112;
  const head = enableShadows(new THREE.Mesh(new THREE.SphereGeometry(headR, 20, 16), skinMat));
  head.scale.set(0.92, 1.08, 0.96);
  head.position.set(0, headR, 0);
  headGroup.add(head);

  // Subtle facial orientation cues (nose + eyes facing +Z so director sees gaze direction!)
  const nose = enableShadows(new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.036, 8), skinMat));
  nose.rotation.x = Math.PI / 2;
  nose.position.set(0, headR - 0.005, headR * 0.96);
  headGroup.add(nose);

  for (const side of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.011, 8, 8), eyeMat);
    eye.position.set(side * 0.036, headR + 0.015, headR * 0.88);
    headGroup.add(eye);
  }

  // Hair Styles
  if (hairStyle !== 'bald') {
    const hairCap = enableShadows(
      new THREE.Mesh(
        new THREE.SphereGeometry(headR * 1.07, 18, 14, 0, Math.PI * 2, 0, Math.PI * 0.62),
        hairMat,
      ),
    );
    hairCap.position.set(0, headR + 0.012, -0.008);
    headGroup.add(hairCap);

    if (hairStyle === 'long') {
      const backHair = enableShadows(
        new THREE.Mesh(new THREE.CapsuleGeometry(headR * 0.85, 0.24, 8, 14), hairMat),
      );
      backHair.scale.set(1.05, 1, 0.55);
      backHair.position.set(0, headR - 0.13, -headR * 0.52);
      headGroup.add(backHair);
    } else if (hairStyle === 'bun') {
      const bun = enableShadows(new THREE.Mesh(new THREE.SphereGeometry(0.058, 14, 12), hairMat));
      bun.position.set(0, headR + 0.075, -headR * 0.78);
      headGroup.add(bun);
    }
  }

  // Arms helper
  const sleeveMat =
    outfit === 'jacket' || outfit === 'suit' ? jacketMat : topMat;

  const buildArm = (side: -1 | 1, pitchDeg: number, rollDeg: number, forearmDeg: number) => {
    const shoulder = new THREE.Group();
    shoulder.position.set(side * shoulderHalf, torsoH - 0.05, 0);
    shoulder.rotation.order = 'ZYX';
    shoulder.rotation.x = pitchDeg * DEG;
    shoulder.rotation.z = rollDeg * DEG;
    torsoGroup.add(shoulder);

    const shoulderJoint = enableShadows(
      new THREE.Mesh(new THREE.SphereGeometry(limbR * 1.15, 12, 10), sleeveMat),
    );
    shoulder.add(shoulderJoint);

    const upperArm = enableShadows(
      new THREE.Mesh(
        new THREE.CapsuleGeometry(limbR, Math.max(0.05, upperArmLen - limbR * 2), 6, 12),
        sleeveMat,
      ),
    );
    upperArm.position.set(0, -upperArmLen / 2, 0);
    shoulder.add(upperArm);

    const elbow = new THREE.Group();
    elbow.position.set(0, -upperArmLen, 0);
    elbow.rotation.x = forearmDeg * DEG;
    shoulder.add(elbow);

    const forearmMat = outfit === 'suit' || outfit === 'jacket' ? sleeveMat : skinMat;
    const forearm = enableShadows(
      new THREE.Mesh(
        new THREE.CapsuleGeometry(limbR * 0.88, Math.max(0.04, forearmLen - limbR * 2), 6, 12),
        forearmMat,
      ),
    );
    forearm.position.set(0, -forearmLen / 2, 0);
    elbow.add(forearm);

    const hand = enableShadows(
      new THREE.Mesh(new THREE.SphereGeometry(limbR * 0.92, 10, 10), skinMat),
    );
    hand.scale.set(0.8, 1.25, 0.55);
    hand.position.set(0, -forearmLen - 0.02, 0);
    elbow.add(hand);
  };

  buildArm(-1, joints.leftArmPitch, joints.leftArmRoll, joints.leftForearm);
  buildArm(1, joints.rightArmPitch, joints.rightArmRoll, joints.rightForearm);

  // Legs helper
  const thighMat = outfit === 'dress' ? skinMat : bottomMat;
  const shinMat = outfit === 'dress' ? skinMat : bottomMat;

  const buildLeg = (side: -1 | 1, thighDeg: number, kneeDeg: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * hipHalf, -0.02, 0);
    hip.rotation.x = thighDeg * DEG;
    hipsGroup.add(hip);

    const thigh = enableShadows(
      new THREE.Mesh(
        new THREE.CapsuleGeometry(legR, Math.max(0.06, thighLen - legR * 2), 6, 12),
        thighMat,
      ),
    );
    thigh.position.set(0, -thighLen / 2, 0);
    hip.add(thigh);

    const knee = new THREE.Group();
    knee.position.set(0, -thighLen, 0);
    knee.rotation.x = Math.max(0, kneeDeg) * DEG;
    hip.add(knee);

    const shin = enableShadows(
      new THREE.Mesh(
        new THREE.CapsuleGeometry(legR * 0.84, Math.max(0.06, shinLen - legR * 1.8), 6, 12),
        shinMat,
      ),
    );
    shin.position.set(0, -shinLen / 2, 0);
    knee.add(shin);

    const shoe = enableShadows(
      new THREE.Mesh(new THREE.BoxGeometry(legR * 1.65, footH, 0.22), shoeMat),
    );
    shoe.position.set(0, -shinLen - footH / 2 + 0.01, 0.045);
    knee.add(shoe);
  };

  buildLeg(-1, joints.leftLegPitch, joints.leftKnee);
  buildLeg(1, joints.rightLegPitch, joints.rightKnee);

  root.position.set(data.position[0], data.position[1], data.position[2]);
  root.rotation.set(data.rotation[0], data.rotation[1], data.rotation[2]);
  root.scale.set(data.scale[0], data.scale[1], data.scale[2]);
  root.visible = data.visible;

  return root;
}
