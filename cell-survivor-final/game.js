// ============================================================
// セルサバイバー FINAL - Game Engine
// ============================================================

(() => {
    'use strict';

    // ── Constants ──
    const FPS = 60;
    const FRAME_TIME = 1000 / FPS;
    const PLAYER_BASE_SPEED = 3.2;
    const PLAYER_BASE_HP = 100;
    const PLAYER_RADIUS = 18;
    const XP_ORB_RADIUS = 7;
    const XP_ATTRACT_RANGE = 120;
    const XP_ATTRACT_SPEED = 6;
    const ENEMY_SPAWN_INTERVAL_BASE = 1200; // ms
    const ENEMY_SPAWN_MIN = 200;
    const BG_GRID_SIZE = 60;

    // ── Util ──
    const rand = (min, max) => Math.random() * (max - min) + min;
    const randInt = (min, max) => Math.floor(rand(min, max + 1));
    const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
    const lerp = (a, b, t) => a + (b - a) * t;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    const angle = (a, b) => Math.atan2(b.y - a.y, b.x - a.x);

    // ── DOM ──
    const canvas = document.getElementById('gameCanvas');
    const ctx = canvas.getContext('2d');
    const $hud = document.getElementById('hud');
    const $hpBar = document.getElementById('hp-bar');
    const $xpBar = document.getElementById('xp-bar');
    const $level = document.getElementById('level-display');
    const $timer = document.getElementById('timer');
    const $kills = document.getElementById('kill-count');
    const $weaponIcons = document.getElementById('weapon-icons');
    const $title = document.getElementById('title-screen');
    const $levelup = document.getElementById('levelup-screen');
    const $choices = document.getElementById('upgrade-choices');
    const $gameover = document.getElementById('gameover-screen');
    const $goTime = document.getElementById('go-time');
    const $goKills = document.getElementById('go-kills');
    const $goLevel = document.getElementById('go-level');

    // ── Resize ──
    function resize() {
        canvas.width = window.innerWidth;
        canvas.height = window.innerHeight;
    }
    window.addEventListener('resize', resize);
    resize();

    // ============================================================
    // Input
    // ============================================================
    const keys = {};
    window.addEventListener('keydown', e => { keys[e.code] = true; });
    window.addEventListener('keyup', e => { keys[e.code] = false; });

    function getInputDir() {
        let dx = 0, dy = 0;
        if (keys['KeyW'] || keys['ArrowUp']) dy = -1;
        if (keys['KeyS'] || keys['ArrowDown']) dy = 1;
        if (keys['KeyA'] || keys['ArrowLeft']) dx = -1;
        if (keys['KeyD'] || keys['ArrowRight']) dx = 1;
        const len = Math.hypot(dx, dy);
        if (len > 0) { dx /= len; dy /= len; }
        return { x: dx, y: dy };
    }

    // ============================================================
    // Weapon Definitions
    // ============================================================
    const WEAPON_DEFS = {
        basicShot: {
            name: 'ベーシックショット', icon: '🔵', desc: '最寄りの敵に弾を発射',
            cooldown: 500, damage: 10, speed: 7, pierce: 1, count: 1, range: 400, size: 5
        },
        orbital: {
            name: 'オービタル', icon: '🟣', desc: '周回する防御弾',
            cooldown: 0, damage: 15, speed: 0, radius: 70, count: 3, size: 8, rotSpeed: 0.03
        },
        spread: {
            name: 'スプレッドショット', icon: '🔴', desc: '複数方向に弾を散射',
            cooldown: 800, damage: 8, speed: 6, pierce: 1, count: 5, range: 300, size: 4, spreadAngle: Math.PI * 0.6
        },
        laser: {
            name: 'レーザー', icon: '⚡', desc: '貫通するレーザー',
            cooldown: 1200, damage: 25, speed: 12, pierce: 999, count: 1, range: 600, size: 3
        },
        homing: {
            name: 'ホーミング', icon: '🟢', desc: '敵を追尾する弾',
            cooldown: 700, damage: 12, speed: 5, pierce: 1, count: 2, range: 500, size: 6, homing: true
        }
    };

    // ============================================================
    // Upgrade Pool
    // ============================================================
    const UPGRADES = [
        { id: 'dmg', icon: '⚔️', name: 'ATK UP', desc: '全武器のダメージ+20%', apply: g => { g.player.dmgMul += 0.2; } },
        { id: 'atkSpd', icon: '💨', name: '攻撃速度 UP', desc: '攻撃クールダウン-15%', apply: g => { g.player.cdMul *= 0.85; } },
        { id: 'speed', icon: '👟', name: '移動速度 UP', desc: '移動速度+15%', apply: g => { g.player.speed *= 1.15; } },
        { id: 'maxHp', icon: '❤️', name: '最大HP UP', desc: '最大HPを+30', apply: g => { g.player.maxHp += 30; g.player.hp = Math.min(g.player.hp + 30, g.player.maxHp); } },
        { id: 'heal', icon: '💖', name: 'HP回復', desc: 'HPを30%回復', apply: g => { g.player.hp = Math.min(g.player.hp + g.player.maxHp * 0.3, g.player.maxHp); } },
        { id: 'spread', icon: '🔴', name: 'スプレッドショット', desc: '散弾を獲得', weapon: 'spread', once: true, apply: g => { g.addWeapon('spread'); } },
        { id: 'orbital', icon: '🟣', name: 'オービタル', desc: '周回弾を獲得', weapon: 'orbital', once: true, apply: g => { g.addWeapon('orbital'); } },
        { id: 'laser', icon: '⚡', name: 'レーザー', desc: '貫通レーザーを獲得', weapon: 'laser', once: true, apply: g => { g.addWeapon('laser'); } },
        { id: 'homing', icon: '🟢', name: 'ホーミング', desc: '追尾弾を獲得', weapon: 'homing', once: true, apply: g => { g.addWeapon('homing'); } },
        { id: 'magnet', icon: '🧲', name: '経験値マグネット', desc: 'XP吸引範囲+40%', apply: g => { g.player.magnetRange *= 1.4; } },
        { id: 'bulletCount', icon: '🎯', name: '弾数 UP', desc: '基本ショット弾数+1', apply: g => { const w = g.player.weapons.find(w => w.type === 'basicShot'); if (w) w.count++; } },
    ];

    // ============================================================
    // Enemy Types
    // ============================================================
    const ENEMY_TYPES = {
        normal: { name: 'ウイルス', radius: 14, speed: 1.2, hp: 20, damage: 8, xp: 10, color: '#ff4081' },
        fast: { name: '高速ウイルス', radius: 10, speed: 2.5, hp: 12, damage: 6, xp: 8, color: '#ffab40' },
        tank: { name: 'タンクウイルス', radius: 22, speed: 0.7, hp: 60, damage: 15, xp: 25, color: '#7c4dff' },
        boss: { name: 'ボスウイルス', radius: 36, speed: 0.5, hp: 300, damage: 25, xp: 100, color: '#ff1744' },
    };

    // ============================================================
    // XP Table
    // ============================================================
    function xpForLevel(lv) { return Math.floor(30 + lv * 20 + lv * lv * 5); }

    // ============================================================
    // Game Class
    // ============================================================
    class Game {
        constructor() {
            this.state = 'title'; // title | playing | levelup | paused | gameover
            this.player = null;
            this.enemies = [];
            this.bullets = [];
            this.orbitals = [];
            this.xpOrbs = [];
            this.particles = [];
            this.dmgTexts = [];
            this.killCount = 0;
            this.elapsed = 0;
            this.lastSpawn = 0;
            this.cameraX = 0;
            this.cameraY = 0;
            this.bgParticles = [];
            this.titleBgCells = [];
            this.initTitleBg();
        }

        // ── Title background ──
        initTitleBg() {
            for (let i = 0; i < 30; i++) {
                this.titleBgCells.push({
                    x: rand(0, canvas.width), y: rand(0, canvas.height),
                    r: rand(4, 20), vx: rand(-0.3, 0.3), vy: rand(-0.3, 0.3),
                    alpha: rand(0.05, 0.2), color: ['#00ff88', '#00e5ff', '#b388ff', '#ff4081'][randInt(0, 3)]
                });
            }
        }

        drawTitleBg() {
            this.titleBgCells.forEach(c => {
                c.x += c.vx; c.y += c.vy;
                if (c.x < -30) c.x = canvas.width + 30;
                if (c.x > canvas.width + 30) c.x = -30;
                if (c.y < -30) c.y = canvas.height + 30;
                if (c.y > canvas.height + 30) c.y = -30;
                ctx.beginPath();
                ctx.arc(c.x, c.y, c.r, 0, Math.PI * 2);
                ctx.fillStyle = c.color;
                ctx.globalAlpha = c.alpha;
                ctx.fill();
                ctx.globalAlpha = 1;
            });
        }

        // ── Start game ──
        start() {
            this.state = 'playing';
            this.player = {
                x: 0, y: 0,
                hp: PLAYER_BASE_HP, maxHp: PLAYER_BASE_HP,
                speed: PLAYER_BASE_SPEED,
                level: 1, xp: 0, xpNext: xpForLevel(1),
                weapons: [],
                dmgMul: 1, cdMul: 1,
                magnetRange: XP_ATTRACT_RANGE,
                invincible: 0,
                facingAngle: 0
            };
            this.enemies = [];
            this.bullets = [];
            this.orbitals = [];
            this.xpOrbs = [];
            this.particles = [];
            this.dmgTexts = [];
            this.killCount = 0;
            this.elapsed = 0;
            this.lastSpawn = 0;
            this.cameraX = 0;
            this.cameraY = 0;
            this.bgParticles = [];
            for (let i = 0; i < 80; i++) {
                this.bgParticles.push({
                    x: rand(-1500, 1500), y: rand(-1500, 1500),
                    r: rand(1, 3), alpha: rand(0.05, 0.15)
                });
            }
            this.addWeapon('basicShot');
            $title.classList.add('hidden');
            $hud.classList.remove('hidden');
            $gameover.classList.add('hidden');
            $levelup.classList.add('hidden');
            this.updateWeaponIcons();
        }

        addWeapon(type) {
            const def = WEAPON_DEFS[type];
            this.player.weapons.push({
                type,
                cooldown: def.cooldown,
                timer: 0,
                damage: def.damage,
                speed: def.speed,
                pierce: def.pierce || 1,
                count: def.count || 1,
                range: def.range || 400,
                size: def.size || 5,
            });
            this.updateWeaponIcons();
        }

        updateWeaponIcons() {
            $weaponIcons.innerHTML = '';
            this.player.weapons.forEach(w => {
                const def = WEAPON_DEFS[w.type];
                const div = document.createElement('div');
                div.className = 'weapon-icon';
                div.textContent = def.icon;
                div.title = def.name;
                $weaponIcons.appendChild(div);
            });
        }

        // ── Update ──
        update(dt) {
            if (this.state !== 'playing') return;
            this.elapsed += dt;

            // Player movement
            const dir = getInputDir();
            this.player.x += dir.x * this.player.speed;
            this.player.y += dir.y * this.player.speed;
            if (dir.x !== 0 || dir.y !== 0) {
                this.player.facingAngle = Math.atan2(dir.y, dir.x);
            }
            this.cameraX = this.player.x - canvas.width / 2;
            this.cameraY = this.player.y - canvas.height / 2;

            // Invincibility
            if (this.player.invincible > 0) this.player.invincible -= dt;

            // Spawn enemies
            this.spawnEnemies(dt);

            // Weapons
            this.updateWeapons(dt);

            // Bullets
            this.updateBullets(dt);

            // Orbitals
            this.updateOrbitals(dt);

            // Enemies
            this.updateEnemies(dt);

            // XP orbs
            this.updateXpOrbs(dt);

            // Particles
            this.updateParticles(dt);

            // Damage texts
            this.updateDmgTexts(dt);

            // HUD
            this.updateHud();

            // Check death
            if (this.player.hp <= 0) {
                this.gameOver();
            }
        }

        // ── Spawn ──
        spawnEnemies(dt) {
            this.lastSpawn += dt;
            const minutes = this.elapsed / 60000;
            const interval = Math.max(ENEMY_SPAWN_MIN, ENEMY_SPAWN_INTERVAL_BASE - minutes * 80);
            const spawnCount = 1 + Math.floor(minutes * 0.5);

            if (this.lastSpawn >= interval) {
                this.lastSpawn = 0;
                for (let i = 0; i < spawnCount; i++) {
                    this.spawnEnemy();
                }
            }

            // Boss every 60 seconds
            if (Math.floor((this.elapsed - dt) / 60000) < Math.floor(this.elapsed / 60000)) {
                this.spawnEnemy('boss');
            }
        }

        spawnEnemy(forceType) {
            let type = forceType;
            if (!type) {
                const r = Math.random();
                const minutes = this.elapsed / 60000;
                if (r < 0.1 + minutes * 0.02) type = 'fast';
                else if (r < 0.15 + minutes * 0.03) type = 'tank';
                else type = 'normal';
            }

            const def = ENEMY_TYPES[type];
            const ang = rand(0, Math.PI * 2);
            const spawnDist = rand(500, 700);
            const minutes = this.elapsed / 60000;
            const hpScale = 1 + minutes * 0.3;

            this.enemies.push({
                x: this.player.x + Math.cos(ang) * spawnDist,
                y: this.player.y + Math.sin(ang) * spawnDist,
                type, radius: def.radius,
                speed: def.speed * (1 + minutes * 0.05),
                hp: def.hp * hpScale, maxHp: def.hp * hpScale,
                damage: def.damage * (1 + minutes * 0.1),
                xp: def.xp,
                color: def.color,
                hitFlash: 0,
                wobble: rand(0, Math.PI * 2),
            });
        }

        // ── Weapons ──
        updateWeapons(dt) {
            this.player.weapons.forEach(w => {
                const def = WEAPON_DEFS[w.type];

                if (w.type === 'orbital') {
                    this.updateOrbitalWeapon(w, def);
                    return;
                }

                w.timer += dt;
                const cd = w.cooldown * this.player.cdMul;
                if (w.timer >= cd) {
                    w.timer = 0;
                    this.fireWeapon(w, def);
                }
            });
        }

        fireWeapon(w, def) {
            // Find nearest enemy
            let nearest = null, nearDist = w.range;
            this.enemies.forEach(e => {
                const d = dist(this.player, e);
                if (d < nearDist) { nearDist = d; nearest = e; }
            });
            if (!nearest && w.type !== 'spread') return;

            const baseAngle = nearest ? angle(this.player, nearest) : this.player.facingAngle;

            if (w.type === 'spread') {
                const spreadDef = WEAPON_DEFS.spread;
                const totalAngle = spreadDef.spreadAngle;
                const count = w.count;
                for (let i = 0; i < count; i++) {
                    const a = baseAngle - totalAngle / 2 + (totalAngle / (count - 1 || 1)) * i;
                    this.bullets.push({
                        x: this.player.x, y: this.player.y,
                        vx: Math.cos(a) * w.speed, vy: Math.sin(a) * w.speed,
                        damage: w.damage * this.player.dmgMul,
                        pierce: w.pierce, size: w.size,
                        life: 600, homing: false,
                        color: '#ff5252', glow: '#ff174480'
                    });
                }
            } else {
                for (let i = 0; i < w.count; i++) {
                    const offsetAngle = w.count > 1 ? (i - (w.count - 1) / 2) * 0.15 : 0;
                    const a = baseAngle + offsetAngle;
                    const isHoming = def.homing || false;
                    const colors = {
                        basicShot: { color: '#448aff', glow: '#448aff80' },
                        laser: { color: '#ffd740', glow: '#ffd74080' },
                        homing: { color: '#00e676', glow: '#00e67680' },
                    };
                    const c = colors[w.type] || { color: '#448aff', glow: '#448aff80' };
                    this.bullets.push({
                        x: this.player.x, y: this.player.y,
                        vx: Math.cos(a) * w.speed, vy: Math.sin(a) * w.speed,
                        damage: w.damage * this.player.dmgMul,
                        pierce: w.pierce, size: w.size,
                        life: 800, homing: isHoming,
                        target: isHoming ? nearest : null,
                        color: c.color, glow: c.glow
                    });
                }
            }
        }

        // ── Orbital ──
        updateOrbitalWeapon(w, def) {
            const wanted = w.count;
            while (this.orbitals.length < wanted) {
                this.orbitals.push({
                    angle: (Math.PI * 2 / wanted) * this.orbitals.length,
                    radius: def.radius, size: def.size,
                    damage: def.damage * this.player.dmgMul,
                    hitCooldowns: new Map()
                });
            }
            this.orbitals.forEach((o, i) => {
                o.angle += def.rotSpeed;
                o.damage = def.damage * this.player.dmgMul;
            });
        }

        updateOrbitals(dt) {
            this.orbitals.forEach(o => {
                const ox = this.player.x + Math.cos(o.angle) * o.radius;
                const oy = this.player.y + Math.sin(o.angle) * o.radius;
                // Hit enemies
                this.enemies.forEach(e => {
                    const d = Math.hypot(ox - e.x, oy - e.y);
                    if (d < o.size + e.radius) {
                        const lastHit = o.hitCooldowns.get(e) || 0;
                        if (this.elapsed - lastHit > 500) {
                            o.hitCooldowns.set(e, this.elapsed);
                            this.damageEnemy(e, o.damage);
                        }
                    }
                });
            });
        }

        // ── Bullets ──
        updateBullets(dt) {
            for (let i = this.bullets.length - 1; i >= 0; i--) {
                const b = this.bullets[i];
                // Homing
                if (b.homing && b.target) {
                    if (b.target.hp > 0) {
                        const a = angle(b, b.target);
                        b.vx = lerp(b.vx, Math.cos(a) * 5, 0.08);
                        b.vy = lerp(b.vy, Math.sin(a) * 5, 0.08);
                    } else {
                        b.homing = false;
                    }
                }
                b.x += b.vx;
                b.y += b.vy;
                b.life -= dt;

                if (b.life <= 0) { this.bullets.splice(i, 1); continue; }

                // Hit enemies
                let remove = false;
                for (let j = this.enemies.length - 1; j >= 0; j--) {
                    const e = this.enemies[j];
                    if (dist(b, e) < b.size + e.radius) {
                        this.damageEnemy(e, b.damage);
                        b.pierce--;
                        if (b.pierce <= 0) { remove = true; break; }
                    }
                }
                if (remove) {
                    this.addParticles(b.x, b.y, b.color, 3, 2);
                    this.bullets.splice(i, 1);
                }
            }
        }

        // ── Enemies ──
        updateEnemies(dt) {
            for (let i = this.enemies.length - 1; i >= 0; i--) {
                const e = this.enemies[i];
                e.wobble += 0.05;
                const a = angle(e, this.player);
                e.x += Math.cos(a) * e.speed;
                e.y += Math.sin(a) * e.speed;
                if (e.hitFlash > 0) e.hitFlash -= dt;

                // Collide with player
                if (dist(e, this.player) < e.radius + PLAYER_RADIUS) {
                    if (this.player.invincible <= 0) {
                        this.player.hp -= e.damage;
                        this.player.invincible = 500;
                        this.addDmgText(this.player.x, this.player.y - 20, Math.round(e.damage), '#ff1744');
                        this.addParticles(this.player.x, this.player.y, '#ff1744', 8, 3);
                    }
                }

                // Remove dead
                if (e.hp <= 0) {
                    this.killCount++;
                    this.spawnXp(e.x, e.y, e.xp);
                    this.addParticles(e.x, e.y, e.color, 12, 4);
                    this.enemies.splice(i, 1);
                }

                // Remove far enemies
                if (dist(e, this.player) > 1200) {
                    this.enemies.splice(i, 1);
                }
            }
        }

        damageEnemy(e, dmg) {
            e.hp -= dmg;
            e.hitFlash = 100;
            this.addDmgText(e.x, e.y - e.radius - 5, Math.round(dmg), '#ffd740');
        }

        // ── XP ──
        spawnXp(x, y, amount) {
            const count = Math.min(Math.ceil(amount / 5), 8);
            const per = amount / count;
            for (let i = 0; i < count; i++) {
                this.xpOrbs.push({
                    x: x + rand(-15, 15), y: y + rand(-15, 15),
                    xp: per, life: 15000, pulse: rand(0, Math.PI * 2)
                });
            }
        }

        updateXpOrbs(dt) {
            for (let i = this.xpOrbs.length - 1; i >= 0; i--) {
                const o = this.xpOrbs[i];
                o.pulse += 0.08;
                o.life -= dt;
                if (o.life <= 0) { this.xpOrbs.splice(i, 1); continue; }

                const d = dist(o, this.player);
                if (d < this.player.magnetRange) {
                    const a = angle(o, this.player);
                    const spd = XP_ATTRACT_SPEED * (1 - d / this.player.magnetRange);
                    o.x += Math.cos(a) * spd;
                    o.y += Math.sin(a) * spd;
                }
                if (d < PLAYER_RADIUS + XP_ORB_RADIUS) {
                    this.player.xp += o.xp;
                    this.xpOrbs.splice(i, 1);
                    this.checkLevelUp();
                }
            }
        }

        checkLevelUp() {
            while (this.player.xp >= this.player.xpNext) {
                this.player.xp -= this.player.xpNext;
                this.player.level++;
                this.player.xpNext = xpForLevel(this.player.level);
                this.showLevelUp();
            }
        }

        // ── Level Up ──
        showLevelUp() {
            this.state = 'levelup';
            $levelup.classList.remove('hidden');

            // Pick 3 random upgrades
            const available = UPGRADES.filter(u => {
                if (u.once && u.weapon) {
                    return !this.player.weapons.some(w => w.type === u.weapon);
                }
                return true;
            });

            const chosen = [];
            const pool = [...available];
            for (let i = 0; i < 3 && pool.length > 0; i++) {
                const idx = randInt(0, pool.length - 1);
                chosen.push(pool.splice(idx, 1)[0]);
            }

            $choices.innerHTML = '';
            chosen.forEach(u => {
                const card = document.createElement('div');
                card.className = 'upgrade-card';
                card.innerHTML = `
                <div class="icon">${u.icon}</div>
                <div class="name">${u.name}</div>
                <div class="desc">${u.desc}</div>
            `;
                card.addEventListener('click', () => {
                    u.apply(this);
                    $levelup.classList.add('hidden');
                    this.state = 'playing';
                    this.updateWeaponIcons();
                });
                $choices.appendChild(card);
            });
        }

        // ── Game Over ──
        gameOver() {
            this.state = 'gameover';
            $hud.classList.add('hidden');
            $gameover.classList.remove('hidden');
            $goTime.textContent = this.formatTime(this.elapsed);
            $goKills.textContent = this.killCount;
            $goLevel.textContent = this.player.level;
        }

        // ── Particles ──
        addParticles(x, y, color, count, size) {
            for (let i = 0; i < count; i++) {
                const a = rand(0, Math.PI * 2);
                const spd = rand(1, 4);
                this.particles.push({
                    x, y,
                    vx: Math.cos(a) * spd, vy: Math.sin(a) * spd,
                    life: rand(200, 500), maxLife: 500,
                    size: rand(1, size), color
                });
            }
        }

        updateParticles(dt) {
            for (let i = this.particles.length - 1; i >= 0; i--) {
                const p = this.particles[i];
                p.x += p.vx; p.y += p.vy;
                p.vx *= 0.96; p.vy *= 0.96;
                p.life -= dt;
                if (p.life <= 0) this.particles.splice(i, 1);
            }
        }

        addDmgText(x, y, value, color) {
            this.dmgTexts.push({ x, y, value, color, life: 600, maxLife: 600 });
        }

        updateDmgTexts(dt) {
            for (let i = this.dmgTexts.length - 1; i >= 0; i--) {
                const t = this.dmgTexts[i];
                t.y -= 0.8;
                t.life -= dt;
                if (t.life <= 0) this.dmgTexts.splice(i, 1);
            }
        }

        // ── Draw ──
        draw() {
            ctx.clearRect(0, 0, canvas.width, canvas.height);

            if (this.state === 'title') {
                this.drawTitleBg();
                return;
            }

            if (!this.player) return;

            ctx.save();
            ctx.translate(-this.cameraX, -this.cameraY);

            this.drawBackground();
            this.drawXpOrbs();
            this.drawEnemies();
            this.drawBullets();
            this.drawOrbitals();
            this.drawPlayer();
            this.drawParticles();
            this.drawDmgTexts();

            ctx.restore();
        }

        drawBackground() {
            const startX = Math.floor(this.cameraX / BG_GRID_SIZE) * BG_GRID_SIZE;
            const startY = Math.floor(this.cameraY / BG_GRID_SIZE) * BG_GRID_SIZE;
            const endX = this.cameraX + canvas.width + BG_GRID_SIZE;
            const endY = this.cameraY + canvas.height + BG_GRID_SIZE;

            ctx.strokeStyle = 'rgba(0, 229, 255, 0.04)';
            ctx.lineWidth = 1;
            for (let x = startX; x < endX; x += BG_GRID_SIZE) {
                ctx.beginPath();
                ctx.moveTo(x, this.cameraY);
                ctx.lineTo(x, this.cameraY + canvas.height);
                ctx.stroke();
            }
            for (let y = startY; y < endY; y += BG_GRID_SIZE) {
                ctx.beginPath();
                ctx.moveTo(this.cameraX, y);
                ctx.lineTo(this.cameraX + canvas.width, y);
                ctx.stroke();
            }

            // Background particles
            ctx.fillStyle = 'rgba(0, 229, 255, 0.08)';
            this.bgParticles.forEach(p => {
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
                ctx.fill();
            });
        }

        drawPlayer() {
            const p = this.player;
            const blink = p.invincible > 0 && Math.floor(p.invincible / 60) % 2;
            if (blink) return;

            // Glow
            const grad = ctx.createRadialGradient(p.x, p.y, 0, p.x, p.y, PLAYER_RADIUS * 2.5);
            grad.addColorStop(0, 'rgba(0,255,136,0.18)');
            grad.addColorStop(1, 'rgba(0,255,136,0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(p.x, p.y, PLAYER_RADIUS * 2.5, 0, Math.PI * 2);
            ctx.fill();

            // Cell body
            ctx.beginPath();
            ctx.arc(p.x, p.y, PLAYER_RADIUS, 0, Math.PI * 2);
            const bodyGrad = ctx.createRadialGradient(p.x - 4, p.y - 4, 2, p.x, p.y, PLAYER_RADIUS);
            bodyGrad.addColorStop(0, '#80ffbf');
            bodyGrad.addColorStop(0.6, '#00ff88');
            bodyGrad.addColorStop(1, '#00cc6a');
            ctx.fillStyle = bodyGrad;
            ctx.fill();
            ctx.strokeStyle = '#00ff88';
            ctx.lineWidth = 2;
            ctx.stroke();

            // Nucleus
            ctx.beginPath();
            ctx.arc(p.x, p.y, PLAYER_RADIUS * 0.4, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(0,80,40,0.6)';
            ctx.fill();

            // Membrane dots
            for (let i = 0; i < 8; i++) {
                const a = (Math.PI * 2 / 8) * i + this.elapsed * 0.001;
                const dx = Math.cos(a) * (PLAYER_RADIUS - 3);
                const dy = Math.sin(a) * (PLAYER_RADIUS - 3);
                ctx.beginPath();
                ctx.arc(p.x + dx, p.y + dy, 2, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(0,255,136,0.5)';
                ctx.fill();
            }
        }

        drawEnemies() {
            this.enemies.forEach(e => {
                const wobX = Math.sin(e.wobble) * 2;
                const wobY = Math.cos(e.wobble * 0.7) * 2;
                const ex = e.x + wobX;
                const ey = e.y + wobY;

                // Glow
                const grad = ctx.createRadialGradient(ex, ey, 0, ex, ey, e.radius * 2);
                grad.addColorStop(0, e.color + '30');
                grad.addColorStop(1, e.color + '00');
                ctx.fillStyle = grad;
                ctx.beginPath();
                ctx.arc(ex, ey, e.radius * 2, 0, Math.PI * 2);
                ctx.fill();

                // Body
                ctx.beginPath();
                // Spiky virus shape
                if (e.type === 'boss') {
                    // Draw boss with crown shape
                    const spikes = 12;
                    for (let i = 0; i < spikes; i++) {
                        const a = (Math.PI * 2 / spikes) * i + this.elapsed * 0.0005;
                        const r1 = e.radius;
                        const r2 = e.radius * 1.35;
                        const a1 = a;
                        const a2 = a + Math.PI / spikes;
                        if (i === 0) ctx.moveTo(ex + Math.cos(a1) * r2, ey + Math.sin(a1) * r2);
                        else ctx.lineTo(ex + Math.cos(a1) * r2, ey + Math.sin(a1) * r2);
                        ctx.lineTo(ex + Math.cos(a2) * r1, ey + Math.sin(a2) * r1);
                    }
                    ctx.closePath();
                } else {
                    const spikes = e.type === 'tank' ? 8 : 6;
                    for (let i = 0; i < spikes; i++) {
                        const a = (Math.PI * 2 / spikes) * i + this.elapsed * 0.002;
                        const r1 = e.radius;
                        const r2 = e.radius * 1.3;
                        const a1 = a;
                        const a2 = a + Math.PI / spikes;
                        if (i === 0) ctx.moveTo(ex + Math.cos(a1) * r2, ey + Math.sin(a1) * r2);
                        else ctx.lineTo(ex + Math.cos(a1) * r2, ey + Math.sin(a1) * r2);
                        ctx.lineTo(ex + Math.cos(a2) * r1, ey + Math.sin(a2) * r1);
                    }
                    ctx.closePath();
                }

                ctx.fillStyle = e.hitFlash > 0 ? '#ffffff' : e.color;
                ctx.fill();
                ctx.strokeStyle = e.hitFlash > 0 ? '#ffffff' : e.color;
                ctx.lineWidth = 1.5;
                ctx.stroke();

                // Inner core
                ctx.beginPath();
                ctx.arc(ex, ey, e.radius * 0.35, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(0,0,0,0.3)';
                ctx.fill();

                // HP bar for non-normal enemies
                if (e.type !== 'normal' && e.type !== 'fast') {
                    const barW = e.radius * 2;
                    const barH = 4;
                    const bx = ex - barW / 2;
                    const by = ey - e.radius - 12;
                    ctx.fillStyle = 'rgba(0,0,0,0.5)';
                    ctx.fillRect(bx, by, barW, barH);
                    ctx.fillStyle = e.color;
                    ctx.fillRect(bx, by, barW * (e.hp / e.maxHp), barH);
                }
            });
        }

        drawBullets() {
            this.bullets.forEach(b => {
                // Trail
                ctx.beginPath();
                ctx.arc(b.x, b.y, b.size * 1.8, 0, Math.PI * 2);
                ctx.fillStyle = b.glow;
                ctx.fill();

                ctx.beginPath();
                ctx.arc(b.x, b.y, b.size, 0, Math.PI * 2);
                ctx.fillStyle = b.color;
                ctx.fill();
            });
        }

        drawOrbitals() {
            this.orbitals.forEach(o => {
                const ox = this.player.x + Math.cos(o.angle) * o.radius;
                const oy = this.player.y + Math.sin(o.angle) * o.radius;

                // Glow
                ctx.beginPath();
                ctx.arc(ox, oy, o.size * 2, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(179,136,255,0.2)';
                ctx.fill();

                ctx.beginPath();
                ctx.arc(ox, oy, o.size, 0, Math.PI * 2);
                ctx.fillStyle = '#b388ff';
                ctx.fill();
            });
        }

        drawXpOrbs() {
            this.xpOrbs.forEach(o => {
                const pulseR = XP_ORB_RADIUS + Math.sin(o.pulse) * 2;
                // Glow
                ctx.beginPath();
                ctx.arc(o.x, o.y, pulseR * 2, 0, Math.PI * 2);
                ctx.fillStyle = 'rgba(0,229,255,0.12)';
                ctx.fill();

                ctx.beginPath();
                ctx.arc(o.x, o.y, pulseR, 0, Math.PI * 2);
                const orbGrad = ctx.createRadialGradient(o.x, o.y, 0, o.x, o.y, pulseR);
                orbGrad.addColorStop(0, '#80f0ff');
                orbGrad.addColorStop(1, '#00bcd4');
                ctx.fillStyle = orbGrad;
                ctx.fill();
            });
        }

        drawParticles() {
            this.particles.forEach(p => {
                const alpha = clamp(p.life / p.maxLife, 0, 1);
                ctx.globalAlpha = alpha;
                ctx.beginPath();
                ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
                ctx.fillStyle = p.color;
                ctx.fill();
            });
            ctx.globalAlpha = 1;
        }

        drawDmgTexts() {
            this.dmgTexts.forEach(t => {
                const alpha = clamp(t.life / t.maxLife, 0, 1);
                ctx.globalAlpha = alpha;
                ctx.font = 'bold 16px Orbitron, sans-serif';
                ctx.fillStyle = t.color;
                ctx.textAlign = 'center';
                ctx.fillText(t.value, t.x, t.y);
            });
            ctx.globalAlpha = 1;
        }

        // ── HUD ──
        updateHud() {
            const p = this.player;
            const hpPct = clamp(p.hp / p.maxHp, 0, 1);
            $hpBar.style.width = (hpPct * 100) + '%';
            if (hpPct > 0.5) $hpBar.style.background = 'linear-gradient(90deg, #00e676, #69f0ae)';
            else if (hpPct > 0.25) $hpBar.style.background = 'linear-gradient(90deg, #ffab40, #ff6e40)';
            else $hpBar.style.background = 'linear-gradient(90deg, #ff1744, #ff5252)';

            const xpPct = p.xpNext > 0 ? clamp(p.xp / p.xpNext, 0, 1) : 0;
            $xpBar.style.width = (xpPct * 100) + '%';
            $level.textContent = p.level;
            $timer.textContent = this.formatTime(this.elapsed);
            $kills.textContent = '撃破: ' + this.killCount;
        }

        formatTime(ms) {
            const sec = Math.floor(ms / 1000);
            const m = Math.floor(sec / 60).toString().padStart(2, '0');
            const s = (sec % 60).toString().padStart(2, '0');
            return m + ':' + s;
        }
    }

    // ============================================================
    // Initialization & Game Loop
    // ============================================================
    const game = new Game();

    let lastTime = 0;
    function gameLoop(timestamp) {
        const dt = Math.min(timestamp - lastTime, 50); // cap delta
        lastTime = timestamp;
        game.update(dt);
        game.draw();
        requestAnimationFrame(gameLoop);
    }
    requestAnimationFrame(gameLoop);

    // ── Event Listeners ──
    document.getElementById('start-btn').addEventListener('click', () => {
        game.start();
    });

    document.getElementById('retry-btn').addEventListener('click', () => {
        game.start();
    });

})();
