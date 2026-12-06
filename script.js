(() => {
  "use strict";

  const canvas = document.getElementById("game");
  const ctx = canvas.getContext("2d");
  const overlay = document.getElementById("start-screen");
  const form = document.getElementById("start-form");
  const nameInput = document.getElementById("hero-name");
  const cardTitle = document.getElementById("card-title");
  const cardCopy = document.getElementById("card-copy");
  const startButton = document.getElementById("start-button");
  const joystick = document.getElementById("joystick");
  const joystickKnob = document.getElementById("joystick-knob");
  const attackButton = document.getElementById("attack-button");
  const dodgeButton = document.getElementById("dodge-button");
  const touchControls = document.getElementById("touch-controls");
  const width = canvas.width;
  const height = canvas.height;
  const targetKills = 15;
  const keys = new Set();
  const trees = [];
  const particles = [];

  let state = "ready";
  let heroName = "Ranger";
  let lastTime = 0;
  let spawnTimer = 1;
  let elapsed = 0;
  let kills = 0;
  let score = 0;
  let shake = 0;
  let pointer = { x: width / 2 + 100, y: height / 2 };
  let touchMove = { x: 0, y: 0 };
  let joystickPointerId = null;
  let audioContext;

  const player = {
    x: width / 2,
    y: height / 2,
    radius: 15,
    health: 100,
    facing: 0,
    attackTimer: 0,
    attackFlash: 0,
    invulnerable: 0,
    dodgeTimer: 0,
    dodgeCooldown: 0
  };
  const enemies = [];
  const runes = [];

  for (let i = 0; i < 38; i += 1) {
    const edge = Math.floor(Math.random() * 4);
    let x = Math.random() * width;
    let y = Math.random() * height;
    if (edge === 0) x = 20 + Math.random() * 110;
    if (edge === 1) x = width - 20 - Math.random() * 110;
    if (edge === 2) y = 20 + Math.random() * 90;
    if (edge === 3) y = height - 20 - Math.random() * 90;
    trees.push({ x, y, size: 20 + Math.random() * 30, tint: Math.random() });
  }

  function sound(frequency, duration, type, volume) {
    try {
      audioContext = audioContext || new (window.AudioContext || window.webkitAudioContext)();
      const oscillator = audioContext.createOscillator();
      const gain = audioContext.createGain();
      oscillator.type = type || "sine";
      oscillator.frequency.setValueAtTime(frequency, audioContext.currentTime);
      gain.gain.setValueAtTime(volume || 0.035, audioContext.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
      oscillator.connect(gain);
      gain.connect(audioContext.destination);
      oscillator.start();
      oscillator.stop(audioContext.currentTime + duration);
    } catch (error) {
      console.warn("Audio could not be played:", error);
    }
  }

  function startGame(event) {
    event.preventDefault();
    heroName = nameInput.value.trim().slice(0, 18) || "Ranger";
    state = "playing";
    elapsed = 0;
    kills = 0;
    score = 0;
    spawnTimer = 0.8;
    enemies.length = 0;
    runes.length = 0;
    particles.length = 0;
    player.x = width / 2;
    player.y = height / 2;
    player.health = 100;
    player.attackTimer = 0;
    player.attackFlash = 0;
    player.invulnerable = 0;
    player.dodgeTimer = 0;
    player.dodgeCooldown = 0;
    resetJoystick();
    overlay.hidden = true;
    keys.clear();
    sound(440, 0.12, "sine", 0.04);
    lastTime = performance.now();
    requestAnimationFrame(loop);
  }

  function finishGame(won) {
    state = won ? "won" : "lost";
    resetJoystick();
    overlay.hidden = false;
    cardTitle.textContent = won ? "The forest is free" : "Lost to the shadows";
    cardCopy.textContent = won
      ? `${heroName}, you defeated all ${targetKills} monsters and escaped the old woods. Your final score is ${score}.`
      : `${heroName}, the forest claimed you after ${kills} monster${kills === 1 ? "" : "s"}. Your score was ${score}. Take a breath and try again.`;
    startButton.textContent = "Play again";
    nameInput.value = heroName;
    nameInput.focus();
  }

  function attack() {
    if (state !== "playing" || player.attackTimer > 0) return;
    player.attackTimer = 0.34;
    player.attackFlash = 0.2;
    sound(190, 0.09, "triangle", 0.03);
    const reach = 76;
    const halfAngle = 0.92;
    let hit = false;
    for (let i = enemies.length - 1; i >= 0; i -= 1) {
      const enemy = enemies[i];
      const dx = enemy.x - player.x;
      const dy = enemy.y - player.y;
      const distance = Math.hypot(dx, dy);
      const angle = Math.atan2(dy, dx);
      const delta = Math.atan2(Math.sin(angle - player.facing), Math.cos(angle - player.facing));
      if (distance < reach + enemy.radius && Math.abs(delta) < halfAngle) {
        enemy.health -= 1;
        enemy.flash = 0.12;
        enemy.x += Math.cos(angle) * 15;
        enemy.y += Math.sin(angle) * 15;
        hit = true;
        if (enemy.health <= 0) defeatEnemy(i);
      }
    }
    if (hit) sound(110, 0.12, "sawtooth", 0.025);
  }

  function attackTowardsNearestEnemy() {
    let nearestEnemy = null;
    let nearestDistance = Infinity;
    for (const enemy of enemies) {
      const distance = Math.hypot(enemy.x - player.x, enemy.y - player.y);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestEnemy = enemy;
      }
    }
    if (nearestEnemy) {
      player.facing = Math.atan2(nearestEnemy.y - player.y, nearestEnemy.x - player.x);
    }
    attack();
  }

  function resetJoystick() {
    joystickPointerId = null;
    touchMove.x = 0;
    touchMove.y = 0;
    joystickKnob.style.setProperty("--joy-x", "0px");
    joystickKnob.style.setProperty("--joy-y", "0px");
  }

  function updateJoystick(event) {
    const bounds = joystick.getBoundingClientRect();
    const radius = Math.min(bounds.width, bounds.height) * 0.36;
    const dx = event.clientX - (bounds.left + bounds.width / 2);
    const dy = event.clientY - (bounds.top + bounds.height / 2);
    const distance = Math.hypot(dx, dy);
    const scale = distance > radius ? radius / distance : 1;
    const offsetX = dx * scale;
    const offsetY = dy * scale;
    const strength = Math.min(1, Math.hypot(offsetX, offsetY) / radius);
    const deadZone = 0.12;
    const output = strength > deadZone ? (strength - deadZone) / (1 - deadZone) : 0;
    const directionLength = Math.hypot(offsetX, offsetY) || 1;

    touchMove.x = offsetX / directionLength * output;
    touchMove.y = offsetY / directionLength * output;
    joystickKnob.style.setProperty("--joy-x", `${offsetX}px`);
    joystickKnob.style.setProperty("--joy-y", `${offsetY}px`);
  }

  function defeatEnemy(index) {
    const enemy = enemies[index];
    kills += 1;
    score += 10;
    for (let i = 0; i < 9; i += 1) {
      const angle = Math.random() * Math.PI * 2;
      particles.push({
        x: enemy.x, y: enemy.y, vx: Math.cos(angle) * (25 + Math.random() * 90),
        vy: Math.sin(angle) * (25 + Math.random() * 90), life: 0.45 + Math.random() * 0.35,
        maxLife: 0.8, color: i % 2 ? "#b8d28a" : "#e4c872", size: 2 + Math.random() * 3
      });
    }
    if (Math.random() < 0.24) runes.push({ x: enemy.x, y: enemy.y, phase: Math.random() * 6 });
    enemies.splice(index, 1);
    sound(320, 0.2, "sine", 0.035);
    if (kills >= targetKills) finishGame(true);
  }

  function dodge() {
    if (state !== "playing" || player.dodgeCooldown > 0) return;
    player.dodgeTimer = 0.19;
    player.dodgeCooldown = 0.8;
    player.invulnerable = 0.3;
    sound(270, 0.1, "sine", 0.025);
  }

  function spawnEnemy() {
    const angle = Math.random() * Math.PI * 2;
    const radius = 350;
    const x = Math.max(26, Math.min(width - 26, player.x + Math.cos(angle) * radius));
    const y = Math.max(26, Math.min(height - 26, player.y + Math.sin(angle) * radius));
    const brute = Math.random() < Math.min(0.32, 0.08 + kills * 0.012);
    enemies.push({
      x, y,
      radius: brute ? 19 : 14,
      health: brute ? 2 : 1,
      speed: brute ? 44 : 58 + Math.min(kills, 8) * 2,
      damage: brute ? 15 : 10,
      attackTimer: 0.3,
      flash: 0,
      phase: Math.random() * Math.PI * 2,
      brute
    });
  }

  function update(dt) {
    elapsed += dt;
    player.attackTimer = Math.max(0, player.attackTimer - dt);
    player.attackFlash = Math.max(0, player.attackFlash - dt);
    player.invulnerable = Math.max(0, player.invulnerable - dt);
    player.dodgeCooldown = Math.max(0, player.dodgeCooldown - dt);
    shake = Math.max(0, shake - dt * 20);

    let mx = touchMove.x;
    let my = touchMove.y;
    if (keys.has("w") || keys.has("arrowup")) my -= 1;
    if (keys.has("s") || keys.has("arrowdown")) my += 1;
    if (keys.has("a") || keys.has("arrowleft")) mx -= 1;
    if (keys.has("d") || keys.has("arrowright")) mx += 1;
    const moveLength = Math.hypot(mx, my) || 1;
    mx /= moveLength;
    my /= moveLength;
    const dodging = player.dodgeTimer > 0;
    if (dodging) {
      player.dodgeTimer = Math.max(0, player.dodgeTimer - dt);
      if (mx === 0 && my === 0) {
        mx = Math.cos(player.facing);
        my = Math.sin(player.facing);
      }
    }
    const speed = dodging ? 440 : 195;
    player.x = Math.max(player.radius, Math.min(width - player.radius, player.x + mx * speed * dt));
    player.y = Math.max(player.radius, Math.min(height - player.radius, player.y + my * speed * dt));

    player.facing = Math.atan2(pointer.y - player.y, pointer.x - player.x);

    spawnTimer -= dt;
    if (spawnTimer <= 0 && enemies.length < 5 && kills < targetKills) {
      spawnEnemy();
      spawnTimer = Math.max(0.72, 1.8 - kills * 0.055);
    }

    for (let i = enemies.length - 1; i >= 0; i -= 1) {
      const enemy = enemies[i];
      enemy.flash = Math.max(0, enemy.flash - dt);
      enemy.phase += dt * 3;
      const dx = player.x - enemy.x;
      const dy = player.y - enemy.y;
      const distance = Math.hypot(dx, dy) || 1;
      if (distance > player.radius + enemy.radius + 3) {
        enemy.x += (dx / distance) * enemy.speed * dt;
        enemy.y += (dy / distance) * enemy.speed * dt;
      } else {
        enemy.attackTimer -= dt;
        if (enemy.attackTimer <= 0 && player.invulnerable <= 0) {
          player.health = Math.max(0, player.health - enemy.damage);
          player.invulnerable = 0.58;
          enemy.attackTimer = 0.9;
          shake = 7;
          sound(80, 0.22, "sawtooth", 0.05);
          if (player.health <= 0) finishGame(false);
        }
      }
    }

    for (let i = runes.length - 1; i >= 0; i -= 1) {
      const rune = runes[i];
      rune.phase += dt * 3;
      if (Math.hypot(rune.x - player.x, rune.y - player.y) < 27) {
        player.health = Math.min(100, player.health + 18);
        score += 5;
        runes.splice(i, 1);
        sound(570, 0.22, "sine", 0.04);
        for (let j = 0; j < 8; j += 1) {
          const angle = Math.random() * Math.PI * 2;
          particles.push({
            x: player.x, y: player.y, vx: Math.cos(angle) * 50, vy: Math.sin(angle) * 50,
            life: 0.5, maxLife: 0.5, color: "#f0d98f", size: 3
          });
        }
      }
    }

    for (let i = particles.length - 1; i >= 0; i -= 1) {
      const particle = particles[i];
      particle.x += particle.vx * dt;
      particle.y += particle.vy * dt;
      particle.life -= dt;
      if (particle.life <= 0) particles.splice(i, 1);
    }
  }

  function drawBackground() {
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, "#25382b");
    gradient.addColorStop(0.52, "#1c2b21");
    gradient.addColorStop(1, "#16241c");
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    ctx.strokeStyle = "#5260441c";
    ctx.lineWidth = 1;
    for (let x = 0; x <= width; x += 48) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, height);
      ctx.stroke();
    }
    for (let y = 0; y <= height; y += 48) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(width, y);
      ctx.stroke();
    }

    for (const tree of trees) {
      ctx.fillStyle = "#101b15";
      ctx.beginPath();
      ctx.ellipse(tree.x + 5, tree.y + tree.size * 0.54, tree.size * 0.73, tree.size * 0.36, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = tree.tint > 0.5 ? "#344633" : "#2d3e31";
      ctx.beginPath();
      ctx.arc(tree.x, tree.y, tree.size * 0.54, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#526048";
      ctx.beginPath();
      ctx.arc(tree.x - tree.size * 0.12, tree.y - tree.size * 0.12, tree.size * 0.25, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5f6843";
      ctx.beginPath();
      ctx.arc(tree.x + tree.size * 0.2, tree.y + tree.size * 0.24, 2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawHealthBar(x, y, value, max, barWidth, color) {
    ctx.fillStyle = "#101510cc";
    ctx.fillRect(x, y, barWidth, 5);
    ctx.fillStyle = color;
    ctx.fillRect(x, y, barWidth * Math.max(0, value / max), 5);
  }

  function drawPlayer() {
    const flicker = player.invulnerable > 0 && Math.floor(elapsed * 20) % 2 === 0;
    ctx.save();
    ctx.translate(player.x, player.y);
    if (flicker) ctx.globalAlpha = 0.48;

    ctx.fillStyle = "#11181088";
    ctx.beginPath();
    ctx.ellipse(1, 10, 17, 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#263b3b";
    ctx.beginPath();
    ctx.ellipse(0, 5, 13, 14, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#5a7765";
    ctx.beginPath();
    ctx.arc(0, -7, 9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#cbbd91";
    ctx.beginPath();
    ctx.arc(Math.cos(player.facing) * 7, -8 + Math.sin(player.facing) * 5, 2, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#d6c58e";
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.moveTo(Math.cos(player.facing + 0.7) * 5, Math.sin(player.facing + 0.7) * 5);
    ctx.lineTo(Math.cos(player.facing) * 25, Math.sin(player.facing) * 25);
    ctx.stroke();

    if (player.attackFlash > 0) {
      ctx.globalAlpha = Math.min(0.8, player.attackFlash * 4);
      ctx.strokeStyle = "#f4e3a0";
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(0, 0, 57, player.facing - 0.92, player.facing + 0.92);
      ctx.stroke();
    }
    ctx.restore();
  }

  function drawEnemy(enemy) {
    const bob = Math.sin(enemy.phase) * 2;
    ctx.save();
    ctx.translate(enemy.x, enemy.y + bob);
    ctx.fillStyle = "#0e130f99";
    ctx.beginPath();
    ctx.ellipse(2, enemy.radius * 0.7, enemy.radius * 1.2, enemy.radius * 0.6, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = enemy.flash > 0 ? "#e5d7a2" : enemy.brute ? "#554344" : "#553d47";
    ctx.beginPath();
    ctx.arc(0, 0, enemy.radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = enemy.brute ? "#8f6557" : "#8a5860";
    ctx.beginPath();
    ctx.arc(-enemy.radius * 0.12, -enemy.radius * 0.24, enemy.radius * 0.58, Math.PI, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f1d780";
    ctx.beginPath();
    ctx.arc(-enemy.radius * 0.34, -2, 2.4, 0, Math.PI * 2);
    ctx.arc(enemy.radius * 0.34, -2, 2.4, 0, Math.PI * 2);
    ctx.fill();
    if (enemy.health > 1) drawHealthBar(-enemy.radius, -enemy.radius - 9, enemy.health, 2, enemy.radius * 2, "#c27c66");
    ctx.restore();
  }

  function drawHud() {
    ctx.fillStyle = "#101710bd";
    ctx.fillRect(18, 18, 235, 78);
    ctx.strokeStyle = "#82906c77";
    ctx.strokeRect(18.5, 18.5, 234, 77);
    ctx.fillStyle = "#e9e1c8";
    ctx.font = "600 14px system-ui, sans-serif";
    ctx.fillText(heroName, 31, 40);
    ctx.fillStyle = "#9eac95";
    ctx.font = "10px system-ui, sans-serif";
    ctx.fillText("HEALTH", 31, 59);
    drawHealthBar(82, 53, player.health, 100, 145, player.health > 30 ? "#a4bd79" : "#cf7664");
    ctx.fillStyle = "#e1d7b6";
    ctx.font = "11px system-ui, sans-serif";
    ctx.fillText(`${Math.ceil(player.health)} / 100`, 82, 75);

    ctx.textAlign = "right";
    ctx.fillStyle = "#101710bd";
    ctx.fillRect(width - 205, 18, 187, 62);
    ctx.strokeStyle = "#82906c77";
    ctx.strokeRect(width - 204.5, 18.5, 186, 61);
    ctx.fillStyle = "#e9e1c8";
    ctx.font = "600 13px system-ui, sans-serif";
    ctx.fillText(`MONSTERS  ${kills} / ${targetKills}`, width - 31, 43);
    ctx.fillStyle = "#d7bd75";
    ctx.font = "12px system-ui, sans-serif";
    ctx.fillText(`SCORE  ${score}`, width - 31, 65);
    ctx.textAlign = "left";

    const cooldown = Math.max(0, 1 - player.dodgeCooldown / 0.8);
    ctx.fillStyle = "#101710bd";
    ctx.fillRect(18, height - 38, 135, 20);
    ctx.fillStyle = "#9eac95";
    ctx.font = "10px system-ui, sans-serif";
    ctx.fillText("DODGE", 27, height - 24);
    ctx.fillStyle = "#465342";
    ctx.fillRect(75, height - 29, 68, 6);
    ctx.fillStyle = "#d7bd75";
    ctx.fillRect(75, height - 29, 68 * cooldown, 6);

    if (kills >= 10 && kills < targetKills) {
      ctx.textAlign = "center";
      ctx.fillStyle = "#e2d6ae";
      ctx.font = "12px system-ui, sans-serif";
      ctx.fillText("The forest grows restless...", width / 2, 34);
      ctx.textAlign = "left";
    }
  }

  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate((Math.random() - 0.5) * shake, (Math.random() - 0.5) * shake);
    drawBackground();

    for (const rune of runes) {
      const pulse = 1 + Math.sin(rune.phase) * 0.16;
      ctx.save();
      ctx.translate(rune.x, rune.y);
      ctx.rotate(rune.phase * 0.3);
      ctx.shadowColor = "#e9d47b";
      ctx.shadowBlur = 17;
      ctx.fillStyle = "#e6ce75";
      ctx.beginPath();
      ctx.moveTo(0, -9 * pulse);
      ctx.lineTo(7 * pulse, 0);
      ctx.lineTo(0, 9 * pulse);
      ctx.lineTo(-7 * pulse, 0);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    }

    for (const enemy of enemies) drawEnemy(enemy);
    for (const particle of particles) {
      ctx.globalAlpha = Math.max(0, particle.life / particle.maxLife);
      ctx.fillStyle = particle.color;
      ctx.beginPath();
      ctx.arc(particle.x, particle.y, particle.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
    drawPlayer();

    const vignette = ctx.createRadialGradient(width / 2, height / 2, 120, width / 2, height / 2, 560);
    vignette.addColorStop(0, "transparent");
    vignette.addColorStop(1, "#08100b88");
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, width, height);
    drawHud();
    ctx.restore();
  }

  function loop(now) {
    if (state !== "playing") return;
    const dt = Math.min((now - lastTime) / 1000, 0.04);
    lastTime = now;
    update(dt);
    draw();
    if (state === "playing") requestAnimationFrame(loop);
  }

  function canvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) * width / rect.width,
      y: (event.clientY - rect.top) * height / rect.height
    };
  }

  form.addEventListener("submit", startGame);
  joystick.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || state !== "playing") return;
    event.preventDefault();
    joystickPointerId = event.pointerId;
    joystick.setPointerCapture(event.pointerId);
    updateJoystick(event);
  });
  joystick.addEventListener("pointermove", (event) => {
    if (event.pointerId === joystickPointerId) {
      event.preventDefault();
      updateJoystick(event);
    }
  });
  joystick.addEventListener("pointerup", (event) => {
    if (event.pointerId === joystickPointerId) resetJoystick();
  });
  joystick.addEventListener("pointercancel", (event) => {
    if (event.pointerId === joystickPointerId) resetJoystick();
  });
  joystick.addEventListener("lostpointercapture", (event) => {
    if (event.pointerId === joystickPointerId) resetJoystick();
  });
  attackButton.addEventListener("click", (event) => {
    event.preventDefault();
    attackTowardsNearestEnemy();
  });
  dodgeButton.addEventListener("click", (event) => {
    event.preventDefault();
    dodge();
  });
  touchControls.addEventListener("touchmove", (event) => event.preventDefault(), { passive: false });
  window.addEventListener("keydown", (event) => {
    const key = event.key.toLowerCase();
    if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(key)) event.preventDefault();
    keys.add(key);
    if (key === " " && !event.repeat) attack();
    if (key === "shift" && !event.repeat) dodge();
  });
  window.addEventListener("keyup", (event) => keys.delete(event.key.toLowerCase()));
  window.addEventListener("blur", () => keys.clear());
  canvas.addEventListener("pointermove", (event) => {
    pointer = canvasPoint(event);
  });
  canvas.addEventListener("pointerdown", (event) => {
    pointer = canvasPoint(event);
    if (event.button === 0) attack();
  });
  canvas.addEventListener("contextmenu", (event) => event.preventDefault());

  drawBackground();
  drawPlayer();
  drawHud();
})();
