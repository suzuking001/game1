import * as THREE from "three";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import * as SkeletonUtils from "three/addons/utils/SkeletonUtils.js";

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0x0f141a, 0.0018);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 2500);
camera.position.set(0, 0, 0);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

const pointerState = {
  isLocked: false,
  yaw: 0,
  pitch: 0,
  sensitivity: 0.002,
  gamepadSensitivity: 1.4,
  minPitch: -0.6,
  maxPitch: 1.1,
};

const inputState = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  ascend: false,
  descend: false,
  boost: false,
  fire: false,
  lockToggle: false,
  quickBoost: false,
};

const gamepadState = {
  index: null,
  prevButtons: [],
};

const hud = document.getElementById("hud");
const status = document.getElementById("status");
const damageOverlay = document.getElementById("damage");
const lockon = document.getElementById("lockon");
document.body.addEventListener("click", () => document.body.requestPointerLock());
document.addEventListener("pointerlockchange", () => {
  pointerState.isLocked = document.pointerLockElement === document.body;
  if (pointerState.isLocked) {
    hud?.classList.add("hidden");
  } else {
    hud?.classList.remove("hidden");
  }
});
document.addEventListener("mousemove", (event) => {
  if (!pointerState.isLocked) return;
  pointerState.yaw -= event.movementX * pointerState.sensitivity;
  pointerState.pitch -= event.movementY * pointerState.sensitivity;
  pointerState.pitch = THREE.MathUtils.clamp(pointerState.pitch, pointerState.minPitch, pointerState.maxPitch);
});

document.addEventListener("mousedown", (event) => {
  if (event.button === 0) {
    inputState.fire = true;
  }
});
document.addEventListener("mouseup", (event) => {
  if (event.button === 0) {
    inputState.fire = false;
  }
});

window.addEventListener("gamepadconnected", (event) => {
  gamepadState.index = event.gamepad.index;
});
window.addEventListener("gamepaddisconnected", (event) => {
  if (gamepadState.index === event.gamepad.index) {
    gamepadState.index = null;
  }
});

const ambient = new THREE.HemisphereLight(0x9fc2d6, 0x1a1d21, 0.55);
scene.add(ambient);

const sun = new THREE.DirectionalLight(0xf7e6c7, 1.2);
sun.position.set(-120, 220, 120);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 10;
sun.shadow.camera.far = 600;
sun.shadow.camera.left = -220;
sun.shadow.camera.right = 220;
sun.shadow.camera.top = 220;
sun.shadow.camera.bottom = -220;
scene.add(sun);

scene.add(new THREE.AmbientLight(0x1b1f24, 0.2));

const cityConfig = {
  grid: 6,
  blockSize: 70,
  roadWidth: 16,
  groundPadding: 90,
};

const colliders = [];
const playerRadius = 1.2;
const worldSize =
  cityConfig.grid * cityConfig.blockSize +
  (cityConfig.grid - 1) * cityConfig.roadWidth;
const worldHalf = worldSize / 2 + cityConfig.groundPadding;

const sky = new THREE.Mesh(
  new THREE.SphereGeometry(1200, 32, 32),
  new THREE.MeshBasicMaterial({
    map: createSkyTexture(),
    side: THREE.BackSide,
  })
);
scene.add(sky);

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(worldSize + cityConfig.groundPadding * 2, worldSize + cityConfig.groundPadding * 2),
  new THREE.MeshStandardMaterial({
    map: createGroundTexture(),
    roughness: 1,
    metalness: 0,
  })
);
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);

const buildingTexture = createBuildingTexture();
createCityBlocks(buildingTexture);
createStreetDetails();

const player = {
  height: 1.7,
};

const playerState = {
  health: 100,
  maxHealth: 100,
  isAlive: true,
};

const flightState = {
  velocity: new THREE.Vector3(),
  accel: 26,
  maxSpeed: 38,
  boostAccel: 48,
  boostMaxSpeed: 72,
  quickBoostImpulse: 46,
  quickBoostCooldown: 0.6,
  lastQuickBoost: -10,
  drag: 0.94,
  minAltitude: 4,
  maxAltitude: 180,
};

const wingState = {
  intensity: 0.5,
};

const playerObject = new THREE.Object3D();
playerObject.position.set(0, 20, 120);
scene.add(playerObject);

const walker = new THREE.Object3D();
playerObject.add(walker);

const playerVisual = new THREE.Object3D();
walker.add(playerVisual);

const fallbackAvatarGroup = new THREE.Group();
playerVisual.add(fallbackAvatarGroup);

const playerModelHolder = new THREE.Object3D();
playerModelHolder.visible = false;
playerVisual.add(playerModelHolder);

const wingGroup = new THREE.Group();
wingGroup.position.set(0, 0.3, -0.4);
playerVisual.add(wingGroup);

const wingMaterial = new THREE.MeshBasicMaterial({
  color: 0x7fd7ff,
  transparent: true,
  opacity: 0.45,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const wingGeometry = new THREE.PlaneGeometry(2.6, 1.3);
const wingLeft = new THREE.Mesh(wingGeometry, wingMaterial);
wingLeft.position.set(-1.4, 0.2, 0);
wingLeft.rotation.y = Math.PI * 0.6;
wingLeft.rotation.z = 0.25;
wingGroup.add(wingLeft);

const wingRight = new THREE.Mesh(wingGeometry, wingMaterial);
wingRight.position.set(1.4, 0.2, 0);
wingRight.rotation.y = -Math.PI * 0.6;
wingRight.rotation.z = -0.25;
wingGroup.add(wingRight);

const sigilMaterial = new THREE.MeshBasicMaterial({
  color: 0x9de4ff,
  transparent: true,
  opacity: 0.25,
  side: THREE.DoubleSide,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const sigil = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.7, 36), sigilMaterial);
sigil.rotation.x = -Math.PI / 2;
sigil.position.y = -1.3;
playerVisual.add(sigil);

const avatar = new THREE.Mesh(
  new THREE.CapsuleGeometry(0.6, 1.4, 4, 8),
  new THREE.MeshStandardMaterial({
    color: 0x4a6a88,
    roughness: 0.6,
    metalness: 0.15,
  })
);
avatar.position.set(0, -0.4, 0);
avatar.castShadow = true;
avatar.receiveShadow = true;
fallbackAvatarGroup.add(avatar);

const legMaterial = new THREE.MeshStandardMaterial({
  color: 0x2e3742,
  roughness: 0.8,
  metalness: 0.05,
});
const legGeometry = new THREE.BoxGeometry(0.35, 1.3, 0.35);

const leftLeg = new THREE.Object3D();
const leftLegMesh = new THREE.Mesh(legGeometry, legMaterial);
leftLegMesh.position.set(0, -0.65, 0);
leftLegMesh.castShadow = true;
leftLeg.add(leftLegMesh);
leftLeg.position.set(-0.35, -0.9, 0);
fallbackAvatarGroup.add(leftLeg);

const rightLeg = new THREE.Object3D();
const rightLegMesh = new THREE.Mesh(legGeometry, legMaterial);
rightLegMesh.position.set(0, -0.65, 0);
rightLegMesh.castShadow = true;
rightLeg.add(rightLegMesh);
rightLeg.position.set(0.35, -0.9, 0);
fallbackAvatarGroup.add(rightLeg);

fallbackAvatarGroup.updateMatrixWorld(true);
const fallbackFootY = new THREE.Box3().setFromObject(fallbackAvatarGroup).min.y;

const cameraRig = {
  distance: 9,
  height: 2.6,
  lookHeight: 1.2,
  smoothing: 0.12,
};

const weapon = {
  cooldown: 0.16,
  lastShot: -10,
  speed: 140,
  damage: 32,
  life: 2.8,
  homingStrength: 5,
};

const projectileConfig = {
  radius: 0.45,
  enemyRadius: 0.55,
};

const projectileGeometry = new THREE.SphereGeometry(0.22, 12, 12);
const projectileMaterials = {
  player: new THREE.MeshStandardMaterial({
    color: 0x8feaff,
    emissive: 0x5fd6ff,
    emissiveIntensity: 1.4,
  }),
  enemy: new THREE.MeshStandardMaterial({
    color: 0xff6a5c,
    emissive: 0xff3b2f,
    emissiveIntensity: 1.2,
  }),
};

const enemyTypes = {
  drone: {
    health: 80,
    radius: 1.3,
    scale: 1.1,
    speed: 18,
    orbitRadius: 36,
    altitude: 12,
    shootRange: 110,
    shootCooldown: 1.4,
    damage: 10,
    projectileSpeed: 85,
  },
  bruiser: {
    health: 160,
    radius: 2.0,
    scale: 1.6,
    speed: 14,
    orbitRadius: 44,
    altitude: 14,
    shootRange: 120,
    shootCooldown: 1.1,
    damage: 14,
    projectileSpeed: 92,
  },
  boss: {
    health: 420,
    radius: 3.4,
    scale: 2.4,
    speed: 10,
    orbitRadius: 60,
    altitude: 18,
    shootRange: 150,
    shootCooldown: 0.9,
    damage: 20,
    projectileSpeed: 105,
  },
};

const lockState = {
  target: null,
  yaw: 0,
  pitch: 0,
  range: 160,
};

const modelConfig = {
  playerUrl: "./assets/player.glb",
  enemyUrl: "./assets/enemy.glb",
  playerScale: 1,
  enemyScale: 1,
};

const gltfLoader = new GLTFLoader();

const enemyGroup = new THREE.Group();
scene.add(enemyGroup);

const enemies = [];
const projectiles = [];
const effects = [];
let enemyModelTemplate = null;

const gameState = {
  time: 0,
  kills: 0,
};

const waveConfig = {
  baseCount: 6,
  spawnInterval: 0.6,
  maxActive: 10,
  bossEvery: 3,
};

const waveState = {
  number: 1,
  queue: [],
  spawnTimer: 0,
  intermission: 0,
  state: "spawning",
};

const clock = new THREE.Clock();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const cameraDesired = new THREE.Vector3();
const cameraLookAt = new THREE.Vector3();
const tempVector = new THREE.Vector3();
const tempVector2 = new THREE.Vector3();

updateCamera(1);
updateStatus();
loadPlayerModel();
loadEnemyModel();

startWave();

document.addEventListener("keydown", (event) => {
  switch (event.code) {
    case "KeyW":
    case "ArrowUp":
      inputState.forward = true;
      break;
    case "KeyS":
    case "ArrowDown":
      inputState.backward = true;
      break;
    case "KeyA":
    case "ArrowLeft":
      inputState.left = true;
      break;
    case "KeyD":
    case "ArrowRight":
      inputState.right = true;
      break;
    case "Space":
      inputState.ascend = true;
      break;
    case "ControlLeft":
    case "ControlRight":
      inputState.descend = true;
      break;
    case "ShiftLeft":
    case "ShiftRight":
      if (!inputState.boost) {
        inputState.quickBoost = true;
      }
      inputState.boost = true;
      break;
    case "KeyF":
      inputState.fire = true;
      break;
    case "KeyQ":
      inputState.lockToggle = true;
      break;
    default:
      break;
  }
});

document.addEventListener("keyup", (event) => {
  switch (event.code) {
    case "KeyW":
    case "ArrowUp":
      inputState.forward = false;
      break;
    case "KeyS":
    case "ArrowDown":
      inputState.backward = false;
      break;
    case "KeyA":
    case "ArrowLeft":
      inputState.left = false;
      break;
    case "KeyD":
    case "ArrowRight":
      inputState.right = false;
      break;
    case "Space":
      inputState.ascend = false;
      break;
    case "ControlLeft":
    case "ControlRight":
      inputState.descend = false;
      break;
    case "ShiftLeft":
    case "ShiftRight":
      inputState.boost = false;
      break;
    case "KeyF":
      inputState.fire = false;
      break;
    default:
      break;
  }
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

renderer.setAnimationLoop(() => {
  const delta = Math.min(clock.getDelta(), 0.033);
  gameState.time = clock.elapsedTime;
  const frameInput = getFrameInput(delta);
  if (pointerState.isLocked && playerState.isAlive) {
    updateMovement(delta, frameInput);
    if (frameInput.fire) {
      tryShoot();
    }
    if (frameInput.lockToggle) {
      toggleLockOn();
    }
  }
  updateEnemies(delta, gameState.time);
  updateProjectiles(delta);
  updateEffects(delta);
  updateLockOn(delta);
  updateCamera(delta);
  updateLockOnUI();
  updateStatus();

  renderer.render(scene, camera);
});

function updateMovement(delta, input) {
  const yaw = pointerState.yaw;
  playerObject.rotation.y = yaw;
  forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  right.crossVectors(forward, up).normalize();

  const desired = tempVector
    .set(0, 0, 0)
    .addScaledVector(right, input.moveX)
    .addScaledVector(forward, input.moveZ)
    .addScaledVector(up, input.moveY);
  if (desired.lengthSq() > 0.001) {
    desired.normalize();
  }

  const accel = input.boost ? flightState.boostAccel : flightState.accel;
  const maxSpeed = input.boost ? flightState.boostMaxSpeed : flightState.maxSpeed;

  flightState.velocity.addScaledVector(desired, accel * delta);

  if (input.quickBoost && gameState.time - flightState.lastQuickBoost >= flightState.quickBoostCooldown) {
    flightState.lastQuickBoost = gameState.time;
    const boostDir = desired.lengthSq() > 0.001 ? desired : forward.clone();
    flightState.velocity.addScaledVector(boostDir, flightState.quickBoostImpulse);
    spawnMagicBurst(playerObject.position, 0x7fd7ff);
  }

  const drag = Math.pow(flightState.drag, delta * 60);
  flightState.velocity.multiplyScalar(drag);

  if (flightState.velocity.length() > maxSpeed) {
    flightState.velocity.setLength(maxSpeed);
  }

  const nextPos = tempVector2.copy(playerObject.position).addScaledVector(flightState.velocity, delta);
  if (!isBlocked(nextPos, playerRadius, nextPos.y)) {
    playerObject.position.copy(nextPos);
  } else {
    flightState.velocity.multiplyScalar(0.2);
  }

  const position = playerObject.position;
  position.x = THREE.MathUtils.clamp(position.x, -worldHalf, worldHalf);
  position.z = THREE.MathUtils.clamp(position.z, -worldHalf, worldHalf);
  position.y = THREE.MathUtils.clamp(position.y, flightState.minAltitude, flightState.maxAltitude);

  const tiltX = THREE.MathUtils.clamp(-input.moveZ * 0.35, -0.6, 0.6);
  const tiltZ = THREE.MathUtils.clamp(input.moveX * 0.5, -0.7, 0.7);
  walker.rotation.x = THREE.MathUtils.lerp(walker.rotation.x, tiltX, 0.12);
  walker.rotation.z = THREE.MathUtils.lerp(walker.rotation.z, tiltZ, 0.12);

  updateFlightVFX(delta, input, flightState.velocity.length());
}

function updateFlightVFX(delta, input, speed) {
  const targetIntensity = input.boost ? 1 : THREE.MathUtils.clamp(speed / flightState.boostMaxSpeed, 0.2, 0.8);
  wingState.intensity = THREE.MathUtils.lerp(wingState.intensity, targetIntensity, 0.15);
  const wingOpacity = 0.25 + wingState.intensity * 0.55;
  wingMaterial.opacity = wingOpacity;
  sigilMaterial.opacity = 0.15 + wingState.intensity * 0.5;
  sigil.rotation.z += delta * (0.8 + wingState.intensity * 2.2);
}

function updateCamera(delta) {
  const yaw = pointerState.yaw;
  const pitch = pointerState.pitch;
  const horizontal = cameraRig.distance * Math.cos(pitch);

  cameraDesired
    .set(
      Math.sin(yaw) * horizontal,
      cameraRig.height + cameraRig.distance * Math.sin(pitch),
      Math.cos(yaw) * horizontal
    )
    .add(playerObject.position);

  const t = 1 - Math.pow(1 - cameraRig.smoothing, delta * 60);
  camera.position.lerp(cameraDesired, t);

  cameraLookAt.set(
    playerObject.position.x,
    playerObject.position.y + cameraRig.lookHeight,
    playerObject.position.z
  );
  camera.lookAt(cameraLookAt);
}

function updateEnemies(delta, now) {
  if (!playerState.isAlive) return;
  updateWave(delta);

  for (let i = enemies.length - 1; i >= 0; i -= 1) {
    const enemy = enemies[i];
    const data = enemy.userData;
    const toPlayer = tempVector.copy(playerObject.position).sub(enemy.position);
    const distance = toPlayer.length();

    if (distance > 0.01) {
      enemy.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);
    }

    data.orbitAngle += data.orbitSpeed * delta * data.orbitDir;
    const orbitOffset = tempVector2
      .set(Math.sin(data.orbitAngle), 0, Math.cos(data.orbitAngle))
      .multiplyScalar(data.orbitRadius);
    const desiredPos = tempVector
      .copy(playerObject.position)
      .add(orbitOffset)
      .setY(playerObject.position.y + data.altitude);

    const toDesired = tempVector2.copy(desiredPos).sub(enemy.position);
    if (toDesired.lengthSq() > 0.01) {
      toDesired.normalize();
      const step = data.speed * delta;
      const nextPos = tempVector.copy(enemy.position).addScaledVector(toDesired, step);
      if (!isBlocked(nextPos, data.radius, nextPos.y)) {
        enemy.position.copy(nextPos);
      }
    }

    if (distance <= data.shootRange && now - data.lastShot >= data.shootCooldown) {
      enemyShoot(enemy, now);
    }

    enemy.position.x = THREE.MathUtils.clamp(enemy.position.x, -worldHalf, worldHalf);
    enemy.position.z = THREE.MathUtils.clamp(enemy.position.z, -worldHalf, worldHalf);
    enemy.position.y = THREE.MathUtils.clamp(enemy.position.y, flightState.minAltitude + 2, flightState.maxAltitude - 8);
  }
}

function updateProjectiles(delta) {
  for (let i = projectiles.length - 1; i >= 0; i -= 1) {
    const projectile = projectiles[i];
    projectile.life -= delta;
    if (projectile.life <= 0) {
      removeProjectile(i);
      continue;
    }

    if (projectile.homingTarget && enemies.includes(projectile.homingTarget)) {
      const toTarget = tempVector.copy(projectile.homingTarget.position).sub(projectile.mesh.position);
      if (toTarget.lengthSq() > 0.01) {
        toTarget.normalize();
        const desired = tempVector2.copy(toTarget).multiplyScalar(projectile.speed);
        projectile.velocity.lerp(desired, projectile.homingStrength * delta);
      }
    }

    projectile.mesh.position.addScaledVector(projectile.velocity, delta);
    const pos = projectile.mesh.position;
    if (
      Math.abs(pos.x) > worldHalf + 120 ||
      Math.abs(pos.z) > worldHalf + 120 ||
      pos.y < 0 ||
      pos.y > flightState.maxAltitude + 80
    ) {
      removeProjectile(i);
      continue;
    }

    if (projectile.owner === "player") {
      if (checkProjectileHitsEnemy(projectile)) {
        removeProjectile(i);
      }
    } else if (projectile.owner === "enemy") {
      if (checkProjectileHitsPlayer(projectile)) {
        removeProjectile(i);
      }
    }
  }
}

function updateEffects(delta) {
  for (let i = effects.length - 1; i >= 0; i -= 1) {
    const effect = effects[i];
    effect.life -= delta;
    if (effect.life <= 0) {
      effect.mesh.geometry.dispose();
      effect.mesh.material.dispose();
      scene.remove(effect.mesh);
      effects.splice(i, 1);
      continue;
    }
    effect.mesh.material.opacity = effect.life / effect.maxLife;
    effect.mesh.scale.addScalar(delta * effect.expandRate);
  }
}

function getFrameInput(delta) {
  const gamepadInput = readGamepadInput(delta);
  const moveX = clampAxis((inputState.right ? 1 : 0) - (inputState.left ? 1 : 0) + gamepadInput.moveX);
  const moveZ = clampAxis((inputState.forward ? 1 : 0) - (inputState.backward ? 1 : 0) + gamepadInput.moveZ);
  const moveY = clampAxis((inputState.ascend ? 1 : 0) - (inputState.descend ? 1 : 0) + gamepadInput.moveY);
  const boost = inputState.boost || gamepadInput.boost;
  const quickBoost = inputState.quickBoost || gamepadInput.quickBoost;
  const fire = inputState.fire || gamepadInput.fire;
  const lockToggle = inputState.lockToggle || gamepadInput.lockToggle;

  inputState.quickBoost = false;
  inputState.lockToggle = false;

  return {
    moveX,
    moveY,
    moveZ,
    boost,
    quickBoost,
    fire,
    lockToggle,
  };
}

function readGamepadInput(delta) {
  const pad = getActiveGamepad();
  if (!pad) {
    return { moveX: 0, moveY: 0, moveZ: 0, boost: false, quickBoost: false, fire: false, lockToggle: false };
  }

  const axes = pad.axes || [];
  const buttons = pad.buttons || [];
  const moveX = applyDeadzone(axes[0] || 0);
  const moveZ = -applyDeadzone(axes[1] || 0);
  const lookX = applyDeadzone(axes[2] || 0, 0.1);
  const lookY = applyDeadzone(axes[3] || 0, 0.1);

  pointerState.yaw -= lookX * pointerState.gamepadSensitivity * delta;
  pointerState.pitch -= lookY * pointerState.gamepadSensitivity * delta;
  pointerState.pitch = THREE.MathUtils.clamp(pointerState.pitch, pointerState.minPitch, pointerState.maxPitch);

  const ascend = buttons[0]?.pressed ? 1 : 0;
  const descend = buttons[1]?.pressed ? 1 : 0;
  const moveY = ascend - descend;
  const boost = buttons[5]?.pressed || false;
  const fire = (buttons[7]?.value || 0) > 0.2;
  const lockPressed = buttons[4]?.pressed || false;

  let quickBoost = false;
  let lockToggle = false;
  if (gamepadState.prevButtons.length) {
    quickBoost = boost && !gamepadState.prevButtons[5];
    lockToggle = lockPressed && !gamepadState.prevButtons[4];
  }

  gamepadState.prevButtons = buttons.map((btn) => btn.pressed);

  return {
    moveX,
    moveY,
    moveZ,
    boost,
    quickBoost,
    fire,
    lockToggle,
  };
}

function getActiveGamepad() {
  const pads = navigator.getGamepads ? navigator.getGamepads() : [];
  if (gamepadState.index !== null && pads[gamepadState.index]) {
    return pads[gamepadState.index];
  }
  for (const pad of pads) {
    if (pad) return pad;
  }
  return null;
}

function applyDeadzone(value, deadzone = 0.15) {
  if (Math.abs(value) < deadzone) return 0;
  return (value - Math.sign(value) * deadzone) / (1 - deadzone);
}

function clampAxis(value) {
  return Math.max(-1, Math.min(1, value));
}

function updateStatus() {
  if (!status) return;
  const health = Math.max(0, Math.round(playerState.health));
  const gunReady = gameState.time - weapon.lastShot >= weapon.cooldown ? "Ready" : "Cooldown";
  const boostReady = gameState.time - flightState.lastQuickBoost >= flightState.quickBoostCooldown ? "Ready" : "Cooling";
  const lockText = lockState.target ? "Locked" : "Free";
  const waveText = waveState.state === "intermission" ? `Wave ${waveState.number} cleared` : `Wave ${waveState.number}`;
  let text = `HP ${health}/${playerState.maxHealth}\nGun ${gunReady}\nBoost ${boostReady}\nLock ${lockText}\n${waveText}\nAlive ${enemies.length} | Incoming ${waveState.queue.length}\nKills ${gameState.kills}`;
  if (!playerState.isAlive) {
    text += "\nGAME OVER - Refresh to retry";
  }
  status.textContent = text;
}

function toggleLockOn() {
  if (lockState.target) {
    lockState.target = null;
    return;
  }
  lockState.target = findLockTarget();
  if (lockState.target) {
    lockState.yaw = pointerState.yaw;
    lockState.pitch = pointerState.pitch;
  }
}

function updateLockOn(delta) {
  if (!lockState.target) return;
  if (!enemies.includes(lockState.target)) {
    lockState.target = null;
    return;
  }

  const toTarget = tempVector.copy(lockState.target.position).sub(playerObject.position);
  const distance = toTarget.length();
  if (distance > lockState.range) {
    lockState.target = null;
    return;
  }

  const horizontal = Math.max(0.001, Math.hypot(toTarget.x, toTarget.z));
  const desiredYaw = Math.atan2(toTarget.x, toTarget.z);
  const desiredPitch = Math.atan2(toTarget.y, horizontal);

  lockState.yaw = THREE.MathUtils.lerpAngle(lockState.yaw, desiredYaw, 0.08 + delta * 0.6);
  lockState.pitch = THREE.MathUtils.lerp(lockState.pitch, desiredPitch, 0.08 + delta * 0.6);
  lockState.pitch = THREE.MathUtils.clamp(lockState.pitch, pointerState.minPitch, pointerState.maxPitch);

  pointerState.yaw = lockState.yaw;
  pointerState.pitch = lockState.pitch;
}

function updateLockOnUI() {
  if (!lockon) return;
  if (!lockState.target) {
    lockon.style.display = "none";
    return;
  }

  tempVector
    .copy(lockState.target.position)
    .add(new THREE.Vector3(0, lockState.target.userData.radius * 0.6, 0))
    .project(camera);
  const x = (tempVector.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-tempVector.y * 0.5 + 0.5) * window.innerHeight;

  if (tempVector.z > 1 || tempVector.z < -1) {
    lockon.style.display = "none";
    return;
  }

  lockon.style.display = "block";
  lockon.style.transform = `translate(-50%, -50%) translate(${x}px, ${y}px)`;
}

function findLockTarget() {
  if (!enemies.length) return null;
  camera.getWorldDirection(tempVector);
  let best = null;
  let bestScore = Infinity;

  for (const enemy of enemies) {
    const toEnemy = tempVector2.copy(enemy.position).sub(playerObject.position);
    const distance = toEnemy.length();
    if (distance > lockState.range) continue;
    const dir = toEnemy.normalize();
    const angle = Math.acos(THREE.MathUtils.clamp(tempVector.dot(dir), -1, 1));
    const score = angle * 3 + distance / lockState.range;
    if (score < bestScore) {
      bestScore = score;
      best = enemy;
    }
  }

  return best;
}

function loadPlayerModel() {
  loadGltf(modelConfig.playerUrl, (gltf) => {
    const model = gltf.scene;
    prepareModelInstance(model, modelConfig.playerScale, fallbackFootY);
    playerModelHolder.add(model);
    playerModelHolder.visible = true;
    fallbackAvatarGroup.visible = false;
  });
}

function loadEnemyModel() {
  loadGltf(modelConfig.enemyUrl, (gltf) => {
    enemyModelTemplate = gltf.scene;
    prepareModelInstance(enemyModelTemplate, modelConfig.enemyScale, fallbackFootY);
    refreshEnemiesVisuals();
  });
}

function loadGltf(url, onLoad) {
  if (!url) return;
  gltfLoader.load(
    url,
    (gltf) => onLoad(gltf),
    undefined,
    () => {
      console.warn(`Failed to load model: ${url}`);
    }
  );
}

function prepareModelInstance(model, scale, footY) {
  model.scale.setScalar(scale);
  model.traverse((child) => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });
  model.updateMatrixWorld(true);
  centerModelOnGround(model);
  if (Number.isFinite(footY)) {
    const box = new THREE.Box3().setFromObject(model);
    model.position.y += footY - box.min.y;
  }
}

function centerModelOnGround(model) {
  const box = new THREE.Box3().setFromObject(model);
  const center = box.getCenter(new THREE.Vector3());
  model.position.x -= center.x;
  model.position.z -= center.z;
  model.position.y -= box.min.y;
}

function tryShoot() {
  if (!pointerState.isLocked || !playerState.isAlive) return;
  if (gameState.time - weapon.lastShot < weapon.cooldown) return;

  weapon.lastShot = gameState.time;
  camera.getWorldDirection(tempVector);
  const spawnPos = tempVector2
    .copy(playerObject.position)
    .addScaledVector(tempVector, 2.4)
    .add(new THREE.Vector3(0, 1.2, 0));
  spawnProjectile({
    position: spawnPos,
    direction: tempVector,
    speed: weapon.speed,
    owner: "player",
    damage: weapon.damage,
    life: weapon.life,
    homingTarget: lockState.target,
    homingStrength: weapon.homingStrength,
  });
  spawnMagicBurst(spawnPos, 0x7fd7ff);
}

function startWave() {
  waveState.queue = buildWaveQueue(waveState.number);
  waveState.spawnTimer = 0;
  waveState.state = "spawning";
}

function updateWave(delta) {
  if (waveState.state === "spawning") {
    waveState.spawnTimer += delta;
    if (
      waveState.queue.length > 0 &&
      waveState.spawnTimer >= waveConfig.spawnInterval &&
      enemies.length < waveConfig.maxActive
    ) {
      const nextType = waveState.queue[0];
      if (spawnEnemy(nextType)) {
        waveState.queue.shift();
      }
      waveState.spawnTimer = 0;
    }

    if (waveState.queue.length === 0 && enemies.length === 0) {
      waveState.state = "intermission";
      waveState.intermission = 2.5;
    }
  } else if (waveState.state === "intermission") {
    waveState.intermission -= delta;
    if (waveState.intermission <= 0) {
      waveState.number += 1;
      startWave();
    }
  }
}

function buildWaveQueue(waveNumber) {
  const total = waveConfig.baseCount + waveNumber * 2;
  const queue = [];
  const hasBoss = waveNumber % waveConfig.bossEvery === 0;
  if (hasBoss) {
    queue.push("boss");
  }
  for (let i = queue.length; i < total; i += 1) {
    if (waveNumber >= 2 && i % 4 === 1) {
      queue.push("bruiser");
    } else {
      queue.push("drone");
    }
  }
  return queue;
}

function spawnEnemy(type = "drone") {
  const config = enemyTypes[type] || enemyTypes.drone;
  const spawnPoint = findSpawnPoint(config);
  if (!spawnPoint) return false;

  const enemyRoot = new THREE.Object3D();
  enemyRoot.position.copy(spawnPoint);
  enemyRoot.userData = {
    type,
    health: config.health,
    maxHealth: config.health,
    radius: config.radius,
    speed: config.speed,
    orbitRadius: config.orbitRadius,
    orbitDir: Math.random() > 0.5 ? 1 : -1,
    orbitAngle: Math.random() * Math.PI * 2,
    orbitSpeed: 0.6 + Math.random() * 0.7,
    altitude: config.altitude + Math.random() * 6,
    shootRange: config.shootRange,
    shootCooldown: config.shootCooldown * (0.8 + Math.random() * 0.4),
    lastShot: -10,
    damage: config.damage,
    projectileSpeed: config.projectileSpeed,
  };

  const enemyVisual = createEnemyVisual(type);
  enemyRoot.userData.visual = enemyVisual;
  enemyRoot.scale.setScalar(config.scale);
  enemyRoot.add(enemyVisual);

  enemyGroup.add(enemyRoot);
  enemies.push(enemyRoot);
  return true;
}

function refreshEnemiesVisuals() {
  for (const enemy of enemies) {
    if (enemy.userData.visual) {
      enemy.remove(enemy.userData.visual);
    }
    const visual = createEnemyVisual(enemy.userData.type);
    enemy.userData.visual = visual;
    enemy.add(visual);
  }
}

function createEnemyVisual(type) {
  if (enemyModelTemplate) {
    return SkeletonUtils.clone(enemyModelTemplate);
  }

  const fallbackGroup = new THREE.Group();
  const colorMap = {
    drone: 0x9a2f2f,
    bruiser: 0xb66a2a,
    boss: 0x6a2fa1,
  };
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: colorMap[type] || 0x8a3b3b,
    roughness: 0.7,
    metalness: 0.15,
  });
  const headMaterial = new THREE.MeshStandardMaterial({
    color: 0xd8c2a6,
    roughness: 0.8,
  });

  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.55, 1.3, 4, 8), bodyMaterial);
  body.position.set(0, -0.4, 0);
  body.castShadow = true;
  body.receiveShadow = true;
  fallbackGroup.add(body);

  const head = new THREE.Mesh(new THREE.SphereGeometry(0.35, 12, 12), headMaterial);
  head.position.set(0, 0.7, 0);
  head.castShadow = true;
  fallbackGroup.add(head);

  return fallbackGroup;
}

function findSpawnPoint(config) {
  const minDistance = 50;
  for (let i = 0; i < 50; i += 1) {
    const angle = Math.random() * Math.PI * 2;
    const dist = THREE.MathUtils.randFloat(60, 120);
    const altitude = THREE.MathUtils.randFloat(8, 26);
    const x = playerObject.position.x + Math.sin(angle) * dist;
    const z = playerObject.position.z + Math.cos(angle) * dist;
    const y = THREE.MathUtils.clamp(playerObject.position.y + altitude, flightState.minAltitude + 4, flightState.maxAltitude - 10);
    const candidate = tempVector.set(x, y, z);
    if (candidate.distanceTo(playerObject.position) < minDistance) continue;
    if (Math.abs(candidate.x) > worldHalf || Math.abs(candidate.z) > worldHalf) continue;
    if (isBlocked(candidate, config.radius, candidate.y)) continue;
    return candidate.clone();
  }
  return null;
}

function removeEnemy(enemyRoot) {
  enemyGroup.remove(enemyRoot);
  const index = enemies.indexOf(enemyRoot);
  if (index >= 0) {
    enemies.splice(index, 1);
  }
}

function damageEnemy(enemyRoot, amount) {
  enemyRoot.userData.health -= amount;
  if (enemyRoot.userData.health <= 0) {
    spawnMagicBurst(enemyRoot.position, 0xffa36b, enemyRoot.userData.radius * 0.7);
    removeEnemy(enemyRoot);
    gameState.kills += 1;
  }
}

function spawnProjectile({ position, direction, speed, owner, damage, life, homingTarget, homingStrength }) {
  const material = owner === "enemy" ? projectileMaterials.enemy : projectileMaterials.player;
  const mesh = new THREE.Mesh(projectileGeometry, material);
  mesh.position.copy(position);
  scene.add(mesh);
  projectiles.push({
    mesh,
    velocity: direction.clone().normalize().multiplyScalar(speed),
    speed,
    owner,
    damage,
    life,
    homingTarget: homingTarget || null,
    homingStrength: homingStrength || 0,
    radius: owner === "enemy" ? projectileConfig.enemyRadius : projectileConfig.radius,
  });
}

function removeProjectile(index) {
  const projectile = projectiles[index];
  scene.remove(projectile.mesh);
  projectiles.splice(index, 1);
}

function checkProjectileHitsEnemy(projectile) {
  for (const enemy of enemies) {
    const hitRadius = enemy.userData.radius + projectile.radius;
    if (projectile.mesh.position.distanceTo(enemy.position) <= hitRadius) {
      damageEnemy(enemy, projectile.damage);
      spawnMagicBurst(projectile.mesh.position, 0x8feaff);
      return true;
    }
  }
  return false;
}

function checkProjectileHitsPlayer(projectile) {
  const hitRadius = playerRadius + projectile.radius + 0.4;
  if (projectile.mesh.position.distanceTo(playerObject.position) <= hitRadius) {
    damagePlayer(projectile.damage);
    spawnMagicBurst(projectile.mesh.position, 0xff6a5c);
    return true;
  }
  return false;
}

function spawnMagicBurst(position, color, size = 1) {
  const geometry = new THREE.RingGeometry(0.4 * size, 0.9 * size, 18);
  const material = new THREE.MeshBasicMaterial({
    color,
    transparent: true,
    opacity: 0.85,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.copy(position);
  mesh.rotation.x = Math.random() * Math.PI;
  mesh.rotation.y = Math.random() * Math.PI;
  scene.add(mesh);
  effects.push({ mesh, life: 0.5, maxLife: 0.5, expandRate: 2.2 + size });
}

function enemyShoot(enemyRoot, now) {
  const data = enemyRoot.userData;
  data.lastShot = now;
  const start = tempVector.copy(enemyRoot.position).add(new THREE.Vector3(0, 1.2, 0));
  const target = tempVector2.copy(playerObject.position).add(new THREE.Vector3(0, 1.1, 0));
  const dir = target.sub(start).normalize();
  spawnProjectile({
    position: start,
    direction: dir,
    speed: data.projectileSpeed,
    owner: "enemy",
    damage: data.damage,
    life: 3,
  });
  spawnMagicBurst(start, 0xff5c4d);
}

function damagePlayer(amount) {
  if (!playerState.isAlive) return;
  playerState.health = Math.max(0, playerState.health - amount);
  triggerDamageFlash();
  if (playerState.health <= 0) {
    playerState.isAlive = false;
    lockState.target = null;
  }
}

let damageTimeout = null;
function triggerDamageFlash() {
  if (!damageOverlay) return;
  damageOverlay.classList.add("active");
  if (damageTimeout) {
    clearTimeout(damageTimeout);
  }
  damageTimeout = setTimeout(() => {
    damageOverlay.classList.remove("active");
    damageTimeout = null;
  }, 120);
}

function isBlocked(position, radius = playerRadius, height = player.height) {
  for (const collider of colliders) {
    if (
      position.x > collider.minX - radius &&
      position.x < collider.maxX + radius &&
      position.z > collider.minZ - radius &&
      position.z < collider.maxZ + radius &&
      height - radius < collider.maxY &&
      height + radius > collider.minY
    ) {
      return true;
    }
  }
  return false;
}

function createCityBlocks(buildingTextureBase) {
  const half = worldSize / 2;
  const blockHalf = cityConfig.blockSize / 2;
  const spacing = cityConfig.blockSize + cityConfig.roadWidth;

  for (let gx = 0; gx < cityConfig.grid; gx += 1) {
    for (let gz = 0; gz < cityConfig.grid; gz += 1) {
      const centerX = -half + blockHalf + gx * spacing;
      const centerZ = -half + blockHalf + gz * spacing;
      if (Math.random() < 0.12) {
        addPark(centerX, centerZ, blockHalf);
        continue;
      }
      populateBlock(centerX, centerZ, blockHalf, buildingTextureBase);
    }
  }
}

function populateBlock(centerX, centerZ, blockHalf, buildingTextureBase) {
  const margin = 5;
  const placed = [];
  const target = 5 + Math.floor(Math.random() * 5);
  let attempts = 0;

  while (placed.length < target && attempts < 80) {
    attempts += 1;
    const width = 10 + Math.random() * 22;
    const depth = 10 + Math.random() * 22;
    const height = 18 + Math.random() * 120;
    const x = THREE.MathUtils.randFloat(
      centerX - blockHalf + margin + width / 2,
      centerX + blockHalf - margin - width / 2
    );
    const z = THREE.MathUtils.randFloat(
      centerZ - blockHalf + margin + depth / 2,
      centerZ + blockHalf - margin - depth / 2
    );

    const rect = {
      minX: x - width / 2 - 2,
      maxX: x + width / 2 + 2,
      minZ: z - depth / 2 - 2,
      maxZ: z + depth / 2 + 2,
    };

    if (placed.some((item) => intersects(item, rect))) {
      continue;
    }

    placed.push(rect);
    addBuilding(x, z, width, depth, height, buildingTextureBase);
  }
}

function addBuilding(x, z, width, depth, height, buildingTextureBase) {
  let colliderHeight = height;
  const geometry = new THREE.BoxGeometry(width, height, depth);
  const texture = buildingTextureBase.clone();
  texture.needsUpdate = true;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(width / 12, height / 18);

  const material = new THREE.MeshStandardMaterial({
    map: texture,
    color: new THREE.Color(0x9197a1).offsetHSL(
      (Math.random() - 0.5) * 0.05,
      (Math.random() - 0.5) * 0.15,
      (Math.random() - 0.5) * 0.1
    ),
    roughness: 0.55,
    metalness: 0.1,
    emissive: new THREE.Color(0x131a22),
    emissiveIntensity: 0.6 + Math.random() * 0.8,
  });

  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, height / 2, z);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  scene.add(mesh);

  colliders.push({
    minX: x - width / 2,
    maxX: x + width / 2,
    minZ: z - depth / 2,
    maxZ: z + depth / 2,
    minY: 0,
    maxY: height,
  });

  if (height > 70 && Math.random() > 0.5) {
    const roofWidth = width * (0.55 + Math.random() * 0.2);
    const roofDepth = depth * (0.55 + Math.random() * 0.2);
    const roofHeight = 4 + Math.random() * 6;
    const roof = new THREE.Mesh(
      new THREE.BoxGeometry(roofWidth, roofHeight, roofDepth),
      new THREE.MeshStandardMaterial({
        color: 0x2c333b,
        roughness: 0.7,
        metalness: 0.2,
      })
    );
    roof.position.set(x, height + roofHeight / 2, z);
    roof.castShadow = true;
    roof.receiveShadow = true;
    scene.add(roof);
    colliderHeight = height + roofHeight;
    colliders[colliders.length - 1].maxY = colliderHeight;
  }
}

function addPark(centerX, centerZ, blockHalf) {
  const size = blockHalf * 1.6;
  const park = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshStandardMaterial({
      color: 0x2b4a34,
      roughness: 0.9,
    })
  );
  park.rotation.x = -Math.PI / 2;
  park.position.set(centerX, 0.02, centerZ);
  park.receiveShadow = true;
  scene.add(park);

  const treeCount = 5 + Math.floor(Math.random() * 8);
  for (let i = 0; i < treeCount; i += 1) {
    addTree(
      THREE.MathUtils.randFloat(centerX - size / 2 + 4, centerX + size / 2 - 4),
      THREE.MathUtils.randFloat(centerZ - size / 2 + 4, centerZ + size / 2 - 4)
    );
  }
}

function addTree(x, z) {
  const trunk = new THREE.Mesh(
    new THREE.CylinderGeometry(0.4, 0.6, 3, 6),
    new THREE.MeshStandardMaterial({ color: 0x5b3a29, roughness: 1 })
  );
  trunk.position.set(x, 1.5, z);
  trunk.castShadow = true;
  scene.add(trunk);

  const crown = new THREE.Mesh(
    new THREE.SphereGeometry(2.3, 10, 10),
    new THREE.MeshStandardMaterial({ color: 0x37613a, roughness: 0.9 })
  );
  crown.position.set(x, 4.5, z);
  crown.castShadow = true;
  crown.receiveShadow = true;
  scene.add(crown);
}

function createStreetDetails() {
  const lampMaterial = new THREE.MeshStandardMaterial({ color: 0x2a2f36, roughness: 0.7 });
  const bulbMaterial = new THREE.MeshStandardMaterial({
    color: 0xffe7b0,
    emissive: 0xffd18b,
    emissiveIntensity: 1.6,
  });
  const lampGeometry = new THREE.CylinderGeometry(0.2, 0.25, 5, 6);
  const bulbGeometry = new THREE.SphereGeometry(0.4, 10, 10);

  const spacing = cityConfig.blockSize + cityConfig.roadWidth;
  const half = worldSize / 2;
  const lampPoints = [];

  for (let i = 0; i <= cityConfig.grid; i += 1) {
    const line = -half - cityConfig.roadWidth / 2 + i * spacing;
    lampPoints.push(line);
  }

  for (const x of lampPoints) {
    for (const z of lampPoints) {
      if (Math.random() > 0.55) continue;
      const lamp = new THREE.Mesh(lampGeometry, lampMaterial);
      lamp.position.set(x + 3, 2.5, z + 3);
      lamp.castShadow = true;
      scene.add(lamp);

      const bulb = new THREE.Mesh(bulbGeometry, bulbMaterial);
      bulb.position.set(x + 3, 5.4, z + 3);
      scene.add(bulb);
    }
  }
}

function createSkyTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  const gradient = ctx.createLinearGradient(0, 0, 0, canvas.height);
  gradient.addColorStop(0, "#0f1824");
  gradient.addColorStop(0.55, "#1d2a38");
  gradient.addColorStop(1, "#2c3b4a");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = "rgba(255,255,255,0.04)";
  for (let i = 0; i < 120; i += 1) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height;
    const size = Math.random() * 2;
    ctx.beginPath();
    ctx.arc(x, y, size, 0, Math.PI * 2);
    ctx.fill();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createGroundTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#3b3f46";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const roadWidth = 88;
  ctx.fillStyle = "#23292f";
  ctx.fillRect(0, canvas.height / 2 - roadWidth / 2, canvas.width, roadWidth);
  ctx.fillRect(canvas.width / 2 - roadWidth / 2, 0, roadWidth, canvas.height);

  ctx.strokeStyle = "rgba(255, 215, 120, 0.8)";
  ctx.lineWidth = 6;
  ctx.setLineDash([14, 18]);
  ctx.beginPath();
  ctx.moveTo(0, canvas.height / 2);
  ctx.lineTo(canvas.width, canvas.height / 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(canvas.width / 2, 0);
  ctx.lineTo(canvas.width / 2, canvas.height);
  ctx.stroke();

  ctx.setLineDash([]);
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 4;
  ctx.strokeRect(12, 12, canvas.width - 24, canvas.height - 24);

  for (let i = 0; i < 80; i += 1) {
    const x = Math.random() * canvas.width;
    const y = Math.random() * canvas.height;
    ctx.fillStyle = `rgba(0,0,0,${Math.random() * 0.15})`;
    ctx.fillRect(x, y, 3 + Math.random() * 6, 3 + Math.random() * 6);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(cityConfig.grid, cityConfig.grid);
  texture.anisotropy = renderer.capabilities.getMaxAnisotropy();
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

function createBuildingTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");

  ctx.fillStyle = "#69707b";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const windowWidth = 18;
  const windowHeight = 26;
  const gapX = 8;
  const gapY = 10;

  for (let y = 10; y < canvas.height - windowHeight; y += windowHeight + gapY) {
    for (let x = 12; x < canvas.width - windowWidth; x += windowWidth + gapX) {
      const lit = Math.random() > 0.35;
      ctx.fillStyle = lit ? "#f4dca8" : "#2d3642";
      ctx.fillRect(x, y, windowWidth, windowHeight);
    }
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

function intersects(a, b) {
  return !(a.maxX < b.minX || a.minX > b.maxX || a.maxZ < b.minZ || a.minZ > b.maxZ);
}
