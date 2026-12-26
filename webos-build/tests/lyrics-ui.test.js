/* Host-side tests for the shipped ES5 player, using invented test lines. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const html = fs.readFileSync(path.join(__dirname, '../app/index.html'), 'utf8');
const script = html.match(/<script>([\s\S]*?)<\/script>/)[1];
const handlers = {};
const requests = [];
class FakeXHR {
    constructor() { requests.push(this); }
    open(method, url) { this.url = url; }
    setRequestHeader() {}
    send() {}
    abort() { this.aborted = true; }
}
const env = vm.createContext({window:{}, XMLHttpRequest:FakeXHR,
    document:{getElementById() { return null; }, addEventListener(name, fn) {
        (handlers[name] || (handlers[name] = [])).push(fn);
    }}, setTimeout, clearTimeout, setInterval, clearInterval});
new vm.Script(script); // Check the complete player syntax.
vm.runInContext(script.replace(/\nstartPlayer\(\);\s*$/, '\n'), env);

const lines = env.parseSyncedLyrics('[ar:Fixture]\n[00:02.50]First example\n[00:06.0][00:08]Next example\n[00:04.000]Middle example\n[00:10.00]');
assert.deepEqual(Array.from(lines, x => x.time), [2.5, 4, 6, 8, 10]);
assert.equal(env.lyricsLineAt(lines, 2.49), -1);
assert.equal(env.lyricsLineAt(lines, 4), 1);
assert.equal(env.lyricsLineAt(lines, 8.1), 3);
assert.equal(env.lyricsLineAt(lines, 3), 0); // backward seek
assert.equal(env.parseSyncedLyrics('[00:01][00:01]One')[0].text, 'One One');
assert.equal(env.parseSyncedLyrics('x'.repeat(65537)).length, 0);

const clock = {context:{currentTime:10}, lyricsSegments:[]};
env.rememberLyricsSegment(clock,44100*20,44100*100,10.1,0.2);
assert.equal(env.currentLyricsClock(clock), null); // not yet played
clock.context.currentTime = 10.2;
assert.ok(Math.abs(env.currentLyricsClock(clock).position - 20.1) < 1e-8);
clock.context.currentTime = 15;
assert.ok(Math.abs(env.currentLyricsClock(clock).position - 20.2) < 1e-8); // paused/buffer empty
env.rememberLyricsSegment(clock,44100*5,44100*100,15,0.1);
assert.equal(env.currentLyricsClock(clock).position, 5); // seek
env.rememberLyricsSegment(clock,0xffffffff,0,15.1,0.1);
clock.context.currentTime = 15.15;
assert.equal(env.currentLyricsClock(clock), null); // no sender position

const element = () => ({textContent:'',style:{}});
const state = {title:element(),artist:element(),album:element(),lyricsPanel:element(),
    lyricsRows:[element(),element(),element()],lyricsMessage:element(),lyricsSwitch:element(),
    cover:element(),lyricsSegments:[],context:{currentTime:0},lyricsLines:[],lyricsStatus:'',lyricsVisible:false};
env.music = state;
state.title.textContent = 'Example Track'; state.artist.textContent = 'Example Artist';
const key = handlers.keydown[handlers.keydown.length-1];
key({keyCode:406,preventDefault(){},stopPropagation(){}});
assert.equal(state.lyricsVisible,true);
assert.equal(state.cover.style.display,'none');
clearTimeout(state.lyricsDebounce); state.lyricsDebounce = null;
env.requestLyrics(state);
assert.ok(requests[0].url.includes('track_name=Example%20Track'));
const old = requests[0];
env.resetLyricsTrack(state); // change track with an in-flight request
clearTimeout(state.lyricsDebounce); state.lyricsDebounce = null;
assert.equal(old.aborted,true);
old.status = 200; old.responseText = JSON.stringify({syncedLyrics:'[00:01]Not this track'}); old.onload();
assert.equal(state.lyricsLines.length,0);
env.requestLyrics(state);
const request = requests[1];
request.status=200; request.responseText=JSON.stringify({syncedLyrics:'[00:00]Opening\n[00:03]Another line'});request.onload();
assert.equal(state.lyricsManual,true); // text can still be read without timing
assert.equal(state.lyricsRows[0].textContent,'Opening');
env.rememberLyricsSegment(state,44100*3,44100*10,0,0.2);
env.renderLyrics(state);
assert.equal(state.lyricsManual,false);
assert.equal(state.lyricsRows[1].textContent,'Another line');
state.artworkRevision = 0;
key({keyCode:13,preventDefault(){},stopPropagation(){}});
assert.equal(state.lyricsVisible,false);
assert.equal(state.lyricsPanel.style.display,'none');
assert.equal(requests.length,2);
console.log('Lyrics UI: parsing, timing, pause, seek, remote and stale-request checks passed');
