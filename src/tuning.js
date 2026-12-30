(function () {
  'use strict';
  const isNode = typeof module === 'object' && module.exports && typeof require === 'function';
  
  const M = globalThis.Mobyard || (globalThis.Mobyard = {});

  // Every tuning value from SPEC.md §2.4–§2.9. test/tuning-sync.test.mjs
  // parses the spec and fails on any difference.
  const TUNING = {
    hero: {
      hp: 20,
      hearts: 10,
      speed: 88,
      protection: 0.8,
      regenDelay: 5,
      regenAmount: 1,
      regenInterval: 2,
      regenCap: 20,
      stun: false,
      knockback: false,
      lives: 1,
    },
    mobs: {
      zombie: { hp: 20, speed: 40, attack: 'melee', damage: 2, range: 12, cooldown: 1.0, stagger: 0.15, points: 100 },
      skeleton: {
        hp: 30, speed: 36, attack: 'arrow', damage: 2, minRange: 48, range: 160, cooldown: 2.2, stagger: 0.25, points: 300,
        arrowSpeed: 150, windup: 0.4,
      },
      creeper: {
        hp: 20, speed: 52, attack: 'blast', damage: 6, range: 32, cooldown: null, stagger: 0.1, points: 400,
        fuse: 1.5, cancelRange: 56, blastRadius: 40, mobDamage: 40,
      },
    },
    mobRules: {
      staggerImmunity: 0.3,
      separation: 10,
      flowDirections: 8,
      stuckDistance: 4,
      stuckTime: 2,
    },
    waves: {
      baseTotal: 12,
      totalPerWave: 6,
      maxTotal: 120,
      skeleton: { fromWave: 3, share: 0.15, base: 2 },
      creeper: { fromWave: 5, share: 0.12, base: 2, wavesPerStep: 2 },
      speedBase: 1,
      speedPerWave: 0.03,
      maxSpeed: 1.4,
      spawnBase: 1.0,
      spawnPerWave: 0.05,
      minSpawnInterval: 0.35,
      liveCap: 60,
      breakTime: 6,
      firstWaveDelay: 2,
    },
    score: {
      startMultiplier: 1,
      multiplierPerKill: 1,
      drainMin: 0.4,
      drainBase: 6,
      drainOffset: 1,
      drainPerLevel: 0.15,
      drainStep: 1,
    },
    weapons: {
      bow: { slot: 1, name: 'Bow', damage: 10, cooldown: 0.35, speed: 300, range: 320, ammo: Infinity, pierce: 1 },
      sword: { slot: 2, name: 'Diamond sword', damage: 20, cooldown: 0.45, range: 28, arc: 120, ammo: 30, knockback: 20 },
      crossbow: { slot: 3, name: 'Crossbow', damage: 30, cooldown: 0.8, speed: 400, range: 400, ammo: 20, pierce: 5 },
      tnt: { slot: 4, name: 'TNT', damage: null, cooldown: 0.6, ammo: 5 },
    },
    maxTnt: 20,
    milestones: [
      { at: 8, weapon: 'sword' },
      { at: 12, weapon: 'crossbow' },
      { at: 16, weapon: 'tnt' },
      { at: 20, upgrade: 'fasterFire', weapons: ['bow', 'crossbow'], cooldownScale: 0.8 },
      { at: 24, upgrade: 'moreDamage', weapons: ['bow', 'sword', 'crossbow'], damageScale: 1.5 },
      { at: 28, upgrade: 'moreAmmo', weapons: ['sword', 'crossbow', 'tnt'], ammoScale: 1.5, refill: true },
      { at: 32, upgrade: 'multishot', weapons: ['crossbow'], bolts: 3, angles: [-10, 0, 10], ammoCost: 1 },
      { at: 36, upgrade: 'biggerBlast', weapons: ['tnt'], radiusScale: 1.5 },
    ],
    pickups: {
      weapon: { lifetime: Infinity, minBlocks: 4, maxBlocks: 8, gateBlocks: 6 },
      ammo: { chance: 0.06, refill: 0.5, lifetime: 10, blink: 3 },
      apple: { chance: 0.03, heal: 8, healCap: 20, lifetime: 10, blink: 3 },
      maxPerKill: 1,
      maxOnFloor: 8,
      radius: 12,
    },
    tnt: {
      fuse: 1.0,
      flash: 0.15,
      chainFuse: 0.3,
      radius: 48,
      biggerRadius: 72,
      mobDamage: 60,
      heroDamage: 4,
    },
    // §2.13 expansion tuning, used from R4 and R5.
    expansion: {
      "difficulties": {
        "easy": {
          "startWave": 1,
          "loadout": [
            "bow"
          ],
          "speed": 0.85,
          "spawnInterval": 1.25,
          "heroDamage": 0.5,
          "heroDamageRoundUp": true,
          "score": 0.75
        },
        "normal": {
          "startWave": 1,
          "loadout": [
            "bow"
          ],
          "speed": 1,
          "spawnInterval": 1,
          "heroDamage": 1,
          "score": 1
        },
        "hard": {
          "startWave": 4,
          "loadout": [
            "bow",
            "sword",
            "potion"
          ],
          "multiplier": 10,
          "usedMilestones": [
            8,
            10
          ],
          "speed": 1.1,
          "spawnInterval": 1,
          "heroDamage": 1,
          "score": 1.5
        }
      },
      "mobs": {
        "spider": {
          "hp": 15,
          "speed": 60,
          "attack": "melee",
          "damage": 2,
          "range": 12,
          "cooldown": 1,
          "stagger": 0.2,
          "points": 150,
          "waves": {
            "fromWave": 2,
            "share": 0.15,
            "base": 2
          }
        },
        "ravager": {
          "hp": 300,
          "hpPerStep": 100,
          "hpStepWaves": 5,
          "speed": 34,
          "attack": "melee",
          "damage": 6,
          "range": 16,
          "cooldown": 1.5,
          "stagger": 0.05,
          "points": 2000,
          "everyWaves": 5,
          "chargeEvery": 6,
          "chargeWindup": 0.6,
          "chargeDistance": 96,
          "chargeSpeed": 140,
          "radius": 5
        }
      },
      "weapons": {
        "potion": {
          "slot": 5,
          "name": "Splash Potion",
          "damage": 40,
          "cooldown": 0.8,
          "range": 96,
          "flight": 0.5,
          "ammo": 10,
          "splash": 40
        },
        "dispenser": {
          "slot": 6,
          "name": "Dispenser",
          "damage": 10,
          "cooldown": 1,
          "ammo": 3,
          "fireInterval": 0.5,
          "range": 160,
          "hp": 40,
          "meleeRange": 16,
          "lifetime": 20,
          "maxArrows": 30,
          "maxActive": 3
        }
      },
      "sharedUpgrades": {
        "moreDamage": [
          "potion",
          "dispenser"
        ],
        "moreAmmo": [
          "potion",
          "dispenser"
        ]
      },
      "milestones": [
        {
          "at": 10,
          "weapon": "potion"
        },
        {
          "at": 14,
          "weapon": "dispenser"
        },
        {
          "at": 22,
          "upgrade": "lingeringSplash",
          "weapons": [
            "potion"
          ],
          "splashScale": 1.5
        },
        {
          "at": 26,
          "upgrade": "quickDispense",
          "weapons": [
            "dispenser"
          ],
          "fireIntervalScale": 0.6,
          "lifetimeScale": 1.5
        }
      ],
      "chest": {
        "heal": 6,
        "healCap": 20,
        "lifetime": 15,
        "blink": 3,
        "dropCap": 8
      }
    },
    // §2.14 biome mobs. Each keeps its slot's stats except for these changes.
    biomes: {
      roster: {
        nether: {
          zombie: { id: 'zombified_piglin', name: 'Zombified Piglin' }, spider: { id: 'magma_cube', name: 'Magma Cube' }, skeleton: { id: 'blaze', name: 'Blaze' },
          creeper: { id: 'hoglin', name: 'Hoglin' }, ravager: { id: 'wither', name: 'Wither' },
        },
        end: {
          zombie: { id: 'enderman', name: 'Enderman' }, spider: { id: 'endermite', name: 'Endermite' }, skeleton: { id: 'shulker', name: 'Shulker' },
          creeper: { id: 'phantom', name: 'Phantom' }, ravager: { id: 'ender_dragon', name: 'Ender Dragon' },
        },
        underwater: {
          zombie: { id: 'drowned', name: 'Drowned' }, spider: { id: 'pufferfish', name: 'Pufferfish' }, skeleton: { id: 'guardian', name: 'Guardian' },
          creeper: { id: 'zombie_nautilus', name: 'Zombie Nautilus' }, ravager: { id: 'elder_guardian', name: 'Elder Guardian' },
        },
      },
      projectiles: { blaze: 'fireball', shulker: 'bullet', guardian: 'beam' },
      charge: { mobs: ['hoglin', 'phantom', 'zombie_nautilus'], distance: 64, speed: 140, windup: 0.8, damage: 4 },
      teleport: { mob: 'enderman', distance: 64, every: 5 },
    },
    // SPEC_PROGRESSION.md values for the active phases, P0 and P17.
    progression: {
      "shared": {
        "unlocksShown": 3
      },
      "save": {
        "version": 3
      },
      "emeralds": {
        "perWave": 3,
        "perKills": 1,
        "killsPer": 25,
        "perElite": 5,
        "perBoss": 10,
        "victory": 25,
        "minimum": 1,
        "difficulty": {
          "easy": 0.75,
          "normal": 1,
          "hard": 1.25,
          "hardcore": 1.5
        }
      },
      "victory": {
        "wave": 15
      },
      "medals": {
        "bronze": {
          "wave": 10,
          "reward": 10
        },
        "silver": {
          "wave": 15,
          "reward": 20
        },
        "gold": {
          "wave": 20,
          "reward": 40
        }
      },
      "path": {
        "open": [
          "open",
          "rooms",
          "heavy"
        ],
        "nether": {
          "wave": 10
        },
        "underwater": {
          "boss": "wither"
        },
        "end": {
          "wave": 10
        }
      },
      "beacon": {
        "vitality": {
          "hp": [
            1,
            2
          ],
          "cost": [
            40,
            120
          ]
        },
        "recovery": {
          "delay": [
            4.5,
            4
          ],
          "cost": [
            30,
            90
          ]
        },
        "reach": {
          "radius": [
            16,
            20
          ],
          "cost": [
            25,
            75
          ]
        },
        "focus": {
          "drain": [
            1.05,
            1.1
          ],
          "cost": [
            50,
            150
          ]
        }
      },
      "enchants": {
        "choices": 3,
        "maxPerRun": 4,
        "tableCost": 75,
        "startPool": [
          "flame",
          "venom",
          "frost",
          "knockback",
          "thorns",
          "swiftness"
        ],
        "tablePool": [
          "looting",
          "protection",
          "efficiency",
          "blastGuard"
        ],
        "flame": {
          "slots": [
            1
          ]
        },
        "venom": {
          "slots": [
            2,
            3
          ]
        },
        "frost": {
          "slots": [
            1,
            3
          ]
        },
        "knockback": {
          "slots": [
            1,
            3
          ],
          "distance": 12
        },
        "thorns": {
          "damage": 8
        },
        "swiftness": {
          "speed": 1.08
        },
        "looting": {
          "drops": 1.5
        },
        "protection": {
          "hp": 2
        },
        "efficiency": {
          "cooldown": 0.9
        },
        "blastGuard": {
          "damage": 0.5
        }
      },
      "status": {
        "fire": {
          "mobDamage": 3,
          "mobTime": 2,
          "heroDamage": 1,
          "heroTime": 2
        },
        "poison": {
          "mobDamage": 2,
          "mobTime": 3,
          "heroDamage": 1,
          "heroTime": 2,
          "heroFloor": 1
        },
        "slowness": {
          "mobSpeed": 0.75,
          "mobTime": 1.5,
          "heroSpeed": 0.8,
          "heroTime": 1.5
        },
        "bossDuration": 0.5,
        "maxParticles": 60
      },
      "elites": {
        "firstWave": 7,
        "cycle": 5,
        "offsets": [
          2,
          4
        ],
        "maxAlive": 1,
        "armored": {
          "hp": 1.5
        },
        "swift": {
          "speed": 1.2
        },
        "charged": {
          "damage": 2
        }
      },
      "pearl": {
        "distance": 64,
        "cooldown": 6,
        "protection": 0.3
      },
      "hazards": {
        "maxShare": 0.05,
        "slow": 0.7
      },
      "bosses": {
        "every": 6,
        "wither": {
          "skulls": 3,
          "spread": 15,
          "damage": 2,
          "speed": 150
        },
        "elder": {
          "windup": 1,
          "damage": 4,
          "range": 160
        },
        "dragon": {
          "windup": 1,
          "damage": 6,
          "speed": 160,
          "length": 160
        }
      },
      "heroes": {
        "alex": {
          "speed": 1.1,
          "hp": -1
        },
        "villager": {
          "speed": 0.92,
          "chestHeal": 10
        },
        "ironGolem": {
          "speed": 0.9,
          "hp": 4
        }
      },
      "variants": {
        "mace": {
          "slot": 2,
          "damage": 35,
          "cooldown": 0.8,
          "reach": 32,
          "arc": 120,
          "knockback": 32,
          "ammo": 20
        },
        "trident": {
          "slot": 3,
          "damage": 25,
          "cooldown": 0.7,
          "range": 200,
          "speed": 300,
          "ammo": 15
        },
        "windCharge": {
          "slot": 5,
          "damage": 15,
          "cooldown": 0.7,
          "radius": 48,
          "knockback": 48,
          "ammo": 12
        }
      },
      "adv": {
        "pearl": {
          "goal": 1
        },
        "nether": {
          "goal": 10
        },
        "underwater": {
          "goal": 1
        },
        "end": {
          "goal": 10
        },
        "alex": {
          "goal": 30
        },
        "villager": {
          "goal": 40
        },
        "ironGolem": {
          "goal": 10
        },
        "mace": {
          "goal": 150
        },
        "trident": {
          "goal": 100
        },
        "windCharge": {
          "goal": 100
        },
        "hardcore": {
          "goal": 15
        },
        "curses": {
          "goal": 1
        },
        "tntBlast": {
          "goal": 10
        },
        "eliteHunter": {
          "goal": 10
        },
        "bronzeAll": {
          "goal": 6
        },
        "goldAny": {
          "goal": 1,
          "reward": 50
        },
        "chain": {
          "goal": 40,
          "reward": 25
        },
        "slayer": {
          "goal": 1000,
          "reward": 25
        },
        "arsenal": {
          "goal": 6,
          "reward": 25
        },
        "bossAll": {
          "goal": 4,
          "reward": 50
        }
      },
      "mastery": { "kills": [100, 400, 1000], "reward": 25 },
      "bestiary": { "mobs": 20, "regular": 25, "boss": 1 },
      "cosmetics": { "armor": { "cost": [40, 80, 120, 200] }, "cape": { "cost": 60 }, "pet": { "cost": 100, "follow": 20 }, "allayBiomes": 2,
        "poof": { "cost": 50, "count": 3 }, "blocks": { "cost": [30, 50, 80] } },
      "hardcore": { "unlockWave": 15, "startWave": 6, "loadout": ["bow", "sword", "potion", "crossbow"], "multiplier": 12, "speed": 1.15, "heroDamage": 1.25, "score": 2 },
      "curses": { "max": 3, "emeraldBonus": 0.15, "haste": { "speed": 1.1 }, "famine": { "drops": 0.5 } },
      "pacing": {
        "beaconMaxGain": 0.2,
        "loadoutBand": 0.2,
        "inRunBand": 0.2,
        "curseSlack": 0.05,
        "runCap": 1200
      }
    },
  };
  M.TUNING = TUNING;

  if (isNode) module.exports = M;
})();
