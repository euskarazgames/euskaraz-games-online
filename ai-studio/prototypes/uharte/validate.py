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
assert 'dodgeCooldown' in js, 'dodge cooldown is missing'
assert 'player-health' in js, 'player health feedback is missing'
assert 'enemy.position.set(0,0,-13)' in js, 'first enemy must align with initial spell direction'
assert '<title>UHARTE' in html
assert 'three@0.128.0' in html and './game.js' in html
assert 'SORGINKERIA' in html and 'HITZ EGIN' in html and 'SAIHESTU' in html and 'JAUZIA' in html
subprocess.run(['node','--check',str(root/'game.js')],check=True)
print('UHARTE static validation: PASS')
