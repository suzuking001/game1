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
  minPitch: -0.6,
  maxPitch: 1.1,
};

const hud = document.getElementById("hud");
const status = document.getElementById("status");
const damageOverlay = document.getElementById("damage");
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
  if (event.button !== 0) return;
  tryShoot();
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

const keys = {
  forward: false,
  backward: false,
  left: false,
  right: false,
  sprint: false,
};

const moveState = {
  velocity: new THREE.Vector3(),
  verticalSpeed: 0,
  onGround: true,
};

const player = {
  height: 1.7,
  walkSpeed: 11,
  runSpeed: 19,
  gravity: 18,
  jumpSpeed: 6.5,
};

const playerState = {
  health: 100,
  maxHealth: 100,
  isAlive: true,
};

const playerObject = new THREE.Object3D();
playerObject.position.set(0, player.height, 120);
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

const walkCycle = {
  phase: 0,
  speed: 0,
};

const cameraRig = {
  distance: 9,
  height: 2.6,
  lookHeight: 1.2,
  smoothing: 0.12,
};

const weapon = {
  cooldown: 0.18,
  lastShot: -10,
  range: 200,
  damage: 45,
};

const enemyConfig = {
  maxCount: 8,
  spawnInterval: 3.5,
  moveSpeed: 4.2,
  health: 100,
  radius: 1.1,
  shootRange: 38,
  shootCooldown: 1.35,
  damage: 8,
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
const enemyTargets = [];
const tracers = [];
let enemyModelTemplate = null;

const gameState = {
  time: 0,
  spawnTimer: 0,
  kills: 0,
};

const clock = new THREE.Clock();
const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);
const cameraDesired = new THREE.Vector3();
const cameraLookAt = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
const tempVector = new THREE.Vector3();
const tempVector2 = new THREE.Vector3();

updateCamera(1);
updateStatus();
loadPlayerModel();
loadEnemyModel();

for (let i = 0; i < 3; i += 1) {
  spawnEnemy();
}

document.addEventListener("keydown", (event) => {
  switch (event.code) {
    case "KeyW":
    case "ArrowUp":
      keys.forward = true;
      break;
    case "KeyS":
    case "ArrowDown":
      keys.backward = true;
      break;
    case "KeyA":
    case "ArrowLeft":
      keys.left = true;
      break;
    case "KeyD":
    case "ArrowRight":
      keys.right = true;
      break;
    case "ShiftLeft":
    case "ShiftRight":
      keys.sprint = true;
      break;
    case "Space":
      if (moveState.onGround) {
        moveState.verticalSpeed = player.jumpSpeed;
        moveState.onGround = false;
      }
      break;
    default:
      break;
  }
});

document.addEventListener("keyup", (event) => {
  switch (event.code) {
    case "KeyW":
    case "ArrowUp":
      keys.forward = false;
      break;
    case "KeyS":
    case "ArrowDown":
      keys.backward = false;
      break;
    case "KeyA":
    case "ArrowLeft":
      keys.left = false;
      break;
    case "KeyD":
    case "ArrowRight":
      keys.right = false;
      break;
    case "ShiftLeft":
    case "ShiftRight":
      keys.sprint = false;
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
  if (pointerState.isLocked && playerState.isAlive) {
    updateMovement(delta);
  }
  updateEnemies(delta, gameState.time);
  updateTracers(delta);
  updateCamera(delta);
  updateStatus();

  renderer.render(scene, camera);
});

function updateMovement(delta) {
  const speed = keys.sprint ? player.runSpeed : player.walkSpeed;
  const moveX = Number(keys.right) - Number(keys.left);
  const moveZ = Number(keys.forward) - Number(keys.backward);
  const moveAmount = Math.min(1, Math.hypot(moveX, moveZ));
  const yaw = pointerState.yaw;
  playerObject.rotation.y = yaw;
  forward.set(-Math.sin(yaw), 0, -Math.cos(yaw));
  right.crossVectors(forward, up).normalize();

  if (moveX !== 0) {
    const offset = moveX * speed * delta;
    playerObject.position.addScaledVector(right, offset);
    if (isBlocked(playerObject.position)) {
      playerObject.position.addScaledVector(right, -offset);
    }
  }

  if (moveZ !== 0) {
    const offset = moveZ * speed * delta;
    playerObject.position.addScaledVector(forward, offset);
    if (isBlocked(playerObject.position)) {
      playerObject.position.addScaledVector(forward, -offset);
    }
  }

  const position = playerObject.position;
  if (Math.abs(position.x) > worldHalf || Math.abs(position.z) > worldHalf) {
    position.x = THREE.MathUtils.clamp(position.x, -worldHalf, worldHalf);
    position.z = THREE.MathUtils.clamp(position.z, -worldHalf, worldHalf);
  }

  moveState.verticalSpeed -= player.gravity * delta;
  position.y += moveState.verticalSpeed * delta;
  if (position.y <= player.height) {
    position.y = player.height;
    moveState.verticalSpeed = 0;
    moveState.onGround = true;
  }

  updateWalkAnimation(delta, moveAmount);
}

function updateWalkAnimation(delta, moveAmount) {
  const target = moveAmount * (keys.sprint ? 2.2 : 1.4);
  walkCycle.speed = THREE.MathUtils.lerp(walkCycle.speed, target, 0.12);
  walkCycle.phase = (walkCycle.phase + walkCycle.speed * delta) % 1;

  const swing = Math.sin(walkCycle.phase * Math.PI * 2);
  const lift = Math.abs(Math.cos(walkCycle.phase * Math.PI * 2));
  const legSwing = swing * (keys.sprint ? 0.9 : 0.6) * moveAmount;

  leftLeg.rotation.x = legSwing;
  rightLeg.rotation.x = -legSwing;
  walker.position.y = lift * 0.06 * moveAmount;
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

  gameState.spawnTimer += delta;
  if (gameState.spawnTimer >= enemyConfig.spawnInterval && enemies.length < enemyConfig.maxCount) {
    spawnEnemy();
    gameState.spawnTimer = 0;
  }

  for (let i = enemies.length - 1; i >= 0; i -= 1) {
    const enemy = enemies[i];
    const toPlayer = tempVector.copy(playerObject.position).sub(enemy.position);
    const distance = toPlayer.length();

    if (distance > 0.01) {
      enemy.rotation.y = Math.atan2(toPlayer.x, toPlayer.z);
    }

    if (distance > 2.6) {
      const dir = toPlayer.normalize();
      const step = enemy.userData.speed * delta;
      const nextPos = tempVector2.copy(enemy.position).addScaledVector(dir, step);

      if (!isBlocked(nextPos, enemyConfig.radius)) {
        enemy.position.copy(nextPos);
      } else {
        const side = tempVector2.set(-dir.z, 0, dir.x);
        const sidePos = tempVector.copy(enemy.position).addScaledVector(side, step * 0.7);
        if (!isBlocked(sidePos, enemyConfig.radius)) {
          enemy.position.copy(sidePos);
        }
      }
    }

    if (distance <= enemyConfig.shootRange && now - enemy.userData.lastShot >= enemy.userData.shootCooldown) {
      enemyShoot(enemy, now);
    }
  }
}

function updateTracers(delta) {
  for (let i = tracers.length - 1; i >= 0; i -= 1) {
    const tracer = tracers[i];
    tracer.life -= delta;
    if (tracer.life <= 0) {
      tracer.line.geometry.dispose();
      tracer.line.material.dispose();
      scene.remove(tracer.line);
      tracers.splice(i, 1);
    } else {
      tracer.line.material.opacity = tracer.life / tracer.maxLife;
    }
  }
}

function updateStatus() {
  if (!status) return;
  const health = Math.max(0, Math.round(playerState.health));
  const gunReady = gameState.time - weapon.lastShot >= weapon.cooldown ? "Ready" : "Cooldown";
  let text = `HP ${health}/${playerState.maxHealth}\nGun ${gunReady}\nEnemies ${enemies.length}/${enemyConfig.maxCount}\nKills ${gameState.kills}`;
  if (!playerState.isAlive) {
    text += "\nGAME OVER - Refresh to retry";
  }
  status.textContent = text;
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
  raycaster.set(camera.position, tempVector);

  const hits = raycaster.intersectObjects(enemyTargets, false);
  const endPoint = tempVector2.copy(camera.position).addScaledVector(tempVector, weapon.range);

  if (hits.length > 0) {
    const hit = hits[0];
    endPoint.copy(hit.point);
    const enemyRoot = hit.object.userData.enemyRoot;
    if (enemyRoot) {
      damageEnemy(enemyRoot, weapon.damage);
    }
  }

  createTracer(camera.position.clone(), endPoint.clone(), 0xb7f2ff, 0.05);
}

function spawnEnemy() {
  const spawnPoint = findSpawnPoint();
  if (!spawnPoint) return;

  const enemyRoot = new THREE.Object3D();
  enemyRoot.position.copy(spawnPoint);
  enemyRoot.userData = {
    health: enemyConfig.health,
    lastShot: -10,
    shootCooldown: enemyConfig.shootCooldown * (0.7 + Math.random() * 0.6),
    speed: enemyConfig.moveSpeed * (0.8 + Math.random() * 0.4),
    targets: [],
  };

  const hitBox = createEnemyHitbox(enemyRoot);
  enemyRoot.userData.hitBox = hitBox;
  registerEnemyTarget(hitBox, enemyRoot);

  const enemyVisual = createEnemyVisual();
  enemyRoot.add(enemyVisual);

  enemyGroup.add(enemyRoot);
  enemies.push(enemyRoot);
}

function refreshEnemiesVisuals() {
  for (const enemy of enemies) {
    for (let i = enemy.children.length - 1; i >= 0; i -= 1) {
      const child = enemy.children[i];
      if (child !== enemy.userData.hitBox) {
        enemy.remove(child);
      }
    }
    enemy.add(createEnemyVisual());
  }
}

function createEnemyVisual() {
  if (enemyModelTemplate) {
    return SkeletonUtils.clone(enemyModelTemplate);
  }

  const fallbackGroup = new THREE.Group();
  const bodyMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x8a3b3b).offsetHSL((Math.random() - 0.5) * 0.08, 0.1, 0.05),
    roughness: 0.7,
    metalness: 0.1,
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

function createEnemyHitbox(enemyRoot) {
  const geometry = new THREE.CapsuleGeometry(enemyConfig.radius, 1.6, 4, 8);
  const material = new THREE.MeshBasicMaterial({
    color: 0x00ff00,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  const hitBox = new THREE.Mesh(geometry, material);
  hitBox.position.set(0, -0.4, 0);
  hitBox.userData.enemyRoot = enemyRoot;
  return hitBox;
}

function findSpawnPoint() {
  const minDistance = 45;
  for (let i = 0; i < 40; i += 1) {
    const x = THREE.MathUtils.randFloat(-worldHalf + 10, worldHalf - 10);
    const z = THREE.MathUtils.randFloat(-worldHalf + 10, worldHalf - 10);
    const candidate = tempVector.set(x, player.height, z);
    if (candidate.distanceTo(playerObject.position) < minDistance) continue;
    if (isBlocked(candidate, enemyConfig.radius)) continue;
    return candidate.clone();
  }
  return null;
}

function registerEnemyTarget(mesh, enemyRoot) {
  mesh.userData.enemyRoot = enemyRoot;
  enemyTargets.push(mesh);
  enemyRoot.userData.targets.push(mesh);
}

function removeEnemy(enemyRoot) {
  enemyGroup.remove(enemyRoot);
  const index = enemies.indexOf(enemyRoot);
  if (index >= 0) {
    enemies.splice(index, 1);
  }
  if (enemyRoot.userData.targets) {
    for (const target of enemyRoot.userData.targets) {
      const tIndex = enemyTargets.indexOf(target);
      if (tIndex >= 0) {
        enemyTargets.splice(tIndex, 1);
      }
    }
  }
}

function damageEnemy(enemyRoot, amount) {
  enemyRoot.userData.health -= amount;
  if (enemyRoot.userData.health <= 0) {
    removeEnemy(enemyRoot);
    gameState.kills += 1;
  }
}

function enemyShoot(enemyRoot, now) {
  enemyRoot.userData.lastShot = now;
  const start = tempVector.copy(enemyRoot.position).add(new THREE.Vector3(0, 1.2, 0));
  const end = tempVector2.copy(playerObject.position).add(new THREE.Vector3(0, 1.1, 0));
  createTracer(start, end, 0xff7b5c, 0.08);
  damagePlayer(enemyConfig.damage);
}

function damagePlayer(amount) {
  if (!playerState.isAlive) return;
  playerState.health = Math.max(0, playerState.health - amount);
  triggerDamageFlash();
  if (playerState.health <= 0) {
    playerState.isAlive = false;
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

function createTracer(start, end, color, maxLife) {
  const geometry = new THREE.BufferGeometry().setFromPoints([start, end]);
  const material = new THREE.LineBasicMaterial({ color, transparent: true, opacity: 0.9 });
  const line = new THREE.Line(geometry, material);
  scene.add(line);
  tracers.push({ line, life: maxLife, maxLife });
}

function isBlocked(position, radius = playerRadius) {
  for (const collider of colliders) {
    if (
      position.x > collider.minX - radius &&
      position.x < collider.maxX + radius &&
      position.z > collider.minZ - radius &&
      position.z < collider.maxZ + radius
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
