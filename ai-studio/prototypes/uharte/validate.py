from pathlib import Path
import subprocess
root=Path(__file__).parent
html=(root/'index.html').read_text()
js=(root/'game.js').read_text()
assert 'forward.multiplyScalar(iz)' in js, 'movement must follow camera-forward direction'
assert 'iz=(keys.KeyW?1:0)-(keys.KeyS?1:0)-joy.y' in js, 'W and joystick-up must move forward'
assert 'blockers.some' in js, 'solid obstacle collision is missing'
assert 'const canMoveTo=(x,z)=>!blockers.some' in js, 'axis-separated collision sliding is missing'
assert 'if(canMoveTo(nx,player.position.z))' in js and 'if(canMoveTo(player.position.x,nz))' in js, 'movement must slide along blocked obstacles'
assert 'const travelled=Math.hypot(player.position.x-beforeX,player.position.z-beforeZ)' in js, 'gait must use actual travelled distance'
assert 'gaitPhase+=travelled*3.4' in js, 'stride phase must advance with movement distance'
assert 'travelled>.0005?Math.sin(gaitPhase)*.48:0' in js, 'blocked movement must not animate walking in place'
assert 'const enemyCanMove=(x,z)=>!blockers.some' in js, 'enemy movement must respect world blockers'
assert 'if(b.object===enemy)return false' in js, 'enemy collision must ignore its own blocker'
assert 'if(enemyCanMove(enemyX,enemy.position.z))' in js and 'if(enemyCanMove(enemy.position.x,enemyZ))' in js, 'enemy should slide along obstacles'
assert 'dodgeCooldown' in js, 'dodge cooldown is missing'
assert 'player-health' in js, 'player health feedback is missing'
assert 'enemy.position.set(0,0,-13)' in js, 'first enemy must align with initial spell direction'
assert '<title>UHARTE' in html
assert 'three@0.128.0' in html and './game.js' in html
assert 'SORGINKERIA' in html and 'HITZ EGIN' in html and 'SAIHESTU' in html and 'JAUZIA' in html
subprocess.run(['node','--check',str(root/'game.js')],check=True)
print('UHARTE static validation: PASS')
\nassert 'const hitWorld=blockers.some' in js, 'magic projectiles must collide with world blockers'\nassert 'if(hitWorld){scene.remove(orb);return}' in js, 'magic projectiles must stop at solid obstacles'\n