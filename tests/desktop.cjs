const { chromium } = require('playwright')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const src = fs
  .readFileSync(path.join(__dirname, '../desktop/plugin.js'), 'utf8')
  .replace(
    "import { host, PALETTE_AREA } from '@hermes/plugin-sdk'",
    'const {host,PALETTE_AREA}=window.sdk',
  )
  .replace('export default {', 'window.plugin = {')
async function test() {
  const browser = await chromium.launch({
    executablePath: process.env.TEST_BROWSER,
    headless: true,
  })
  try {
    const p = await browser.newPage({ viewport: { width: 820, height: 640 }, deviceScaleFactor: 2 })
    const errors = []
    p.on('pageerror', (e) => errors.push(e))
    await p.setContent(fs.readFileSync(path.join(__dirname, 'composer.html'), 'utf8'))
    await p.evaluate(() => {
      const atom = (val) => {
        const listeners = new Set()
        return {
          get: () => val,
          listen: (f) => {
            listeners.add(f)
            return () => listeners.delete(f)
          },
          set: (x) => {
            val = x
            for (const fn of listeners) fn(x)
          },
        }
      }
      const state = (window.state = {
        activeSessionId: atom('A'),
        focusedSessionId: atom('A'),
        focusedStoredSessionId: atom('archive'),
        profile: atom('default'),
        connectionId: atom('local'),
        focusedUsage: atom({ context_max: 32768 }),
        focusedSessionOwner: atom({ profile: 'default', connectionId: 'local' }),
        busy: atom(false),
        busyBySession: atom({}),
      })
      const ed = document.querySelector('#editor')
      const x = (window.x = {
        events: {},
        calls: [],
        writes: [],
        notices: [],
        commands: {},
        prefs: {},
        out: 'yeah group it by priority',
        wait: 0,
        submits: 0,
      })
      window.sdk = {
        PALETTE_AREA: 'palette',
        host: {
          state,
          notify: (msg) => x.notices.push(msg.message),
          composer: {
            getDraft: async (sid) => x.secretDraft || ed.textContent,
            insertText: async (sid, text, opts) => {
              x.writes.push([sid, text, opts])
              ed.textContent = text
              return true
            },
            submit: () => x.submits++,
          },
          request: async (m, args) => {
            x.calls.push({ m, args })
            if (m === 'config.get')
              return { config: { private: 'must never leave settings', memory: x.settings || {} } }
            if (m === 'learning.frames') {
              if ('profile' in args || 'session_id' in args) throw Error('invalid journey params')
              if (x.failMemory) throw Error('memory is offline')
              return {
                buckets: [
                  {
                    nodes: [
                      { id: 'not-a-memory', body: 'unrelated skill' },
                      {
                        id: 'memory:memory:0:abc123',
                        body: 'The Linux photo machine has two GPUs.',
                      },
                      {
                        id: 'memory:profile:1:aaaa',
                        body: 'Prefers the same web UI on both machines.',
                      },
                      { id: 'memory:memory:2:abcd', body: 'a'.repeat(1200) },
                      { id: 'memory:memory:3:bcde', body: 'api_key=fake-credential' },
                    ],
                  },
                ],
              }
            }
            if (m === 'learning.detail')
              return {
                ok: true,
                kind: 'memory',
                id: args.id,
                content: 'a'.repeat(1200) + ' end of the saved note',
              }
            if (m === 'session.history')
              return {
                messages: x.history || [
                  { role: 'user', text: 'password:fakepassword' },
                  { role: 'assistant', text: 'some context' },
                  { role: 'system', text: 'secret system' },
                  { role: 'tool', text: 'private tool' },
                  {
                    role: 'user',
                    text: 'can you organize my notes?',
                    reasoning: 'secret reasoning',
                  },
                  { role: 'assistant', display_kind: 'hidden', text: 'hidden message' },
                  { role: 'assistant', text: 'Should I group them by priority?' },
                ],
              }
            if (m !== 'llm.oneshot') throw Error(m)
            if (x.wait) await new Promise((r) => setTimeout(r, x.wait))
            return { text: x.out }
          },
        },
      }
      window.ctx = {
        storage: { get: (k, f) => x.prefs[k] ?? f, set: (k, v) => (x.prefs[k] = v) },
        onEvent: (e, fn) => (x.events[e] = fn),
        onDispose: (fn) => (x.dispose = fn),
        register: (pl) => (x.commands[pl.id] = pl.data.run),
      }
      document.querySelector('#root').onsubmit = (e) => {
        e.preventDefault()
        x.submits++
      }
      window.fire = (id = 'turn1', sid = 'A', type = 'message.complete', status = 'complete') =>
        x.events[type]({
          session_id: sid,
          turn_id: id,
          type,
          payload: { text: 'Should I group them by priority?', status },
        })
      ed.focus()
    })
    await p.addScriptTag({ content: src })
    await p.evaluate(() => window.plugin.register(window.ctx))
    const peek = () =>
      p.evaluate(() => ({
        writes: x.writes,
        calls: x.calls,
        notices: x.notices,
        text: editor.textContent,
        hint: !!document.querySelector('[data-tab-reply-hint]'),
        submits: x.submits,
      }))
    const has = async () => p.waitForSelector('[data-tab-reply-hint]', { timeout: 2500 })
    const wait = (t) => p.waitForTimeout(t)
    const key = (k) => p.keyboard.press(k)
    const reset = () =>
      p.evaluate(() => {
        editor.textContent = ''
        editor.focus()
      })
    const turn = (i) => p.evaluate((i) => fire('t' + i), i)
    const quiet = async () => {
      await wait(290)
      assert.equal((await peek()).hint, false)
    }
    await quiet()
    assert.equal((await peek()).calls.length, 0)
    await p.evaluate(() => {
      fire('other', 'B')
      fire('abort', 'A', 'message.complete', 'interrupted')
    })
    await quiet()
    assert.equal((await peek()).calls.length, 0)
    await turn(1)
    await has()
    const first = await peek()
    assert.equal(first.text, '')
    assert.equal(first.calls.filter((c) => c.m === 'llm.oneshot').length, 1)
    const prompt = first.calls.at(-1).args.input
    assert.match(prompt, /two GPUs/)
    assert.match(prompt, /web UI on both/)
    assert.match(prompt, /end of the saved note/)
    assert.doesNotMatch(prompt, /fake-credential|unrelated skill|must never leave settings/)
    assert.doesNotMatch(
      prompt,
      /secret system|private tool|secret reasoning|fakepassword|hidden message/,
    )
    assert.match(prompt, /organize my notes/)
    assert.match(prompt, /redacted/)

    await key('Tab')
    await wait(40)
    let result = await peek()
    assert.equal(result.hint, false)
    assert.equal(result.text, 'yeah group it by priority')
    assert.deepEqual(result.writes, [['A', result.text, { mode: 'inline' }]])
    assert.equal(result.submits, 0)
    console.log(
      'PASS  Preview never entered the draft until Tab, no send. Context filtering and redaction passed.',
    )
    await reset()
    await turn(1)
    await quiet()
    await turn(2)
    await has()
    await key('Escape')
    await quiet()
    assert.equal((await peek()).text, '')
    await turn(3)
    await has()
    await key('Shift+Tab')
    assert.equal((await peek()).writes.length, 1)
    await reset()
    await p.keyboard.type('/skill')
    await quiet()
    assert.equal((await peek()).text, '/skill')
    const n = (await peek()).calls.length
    await turn(4)
    await quiet()
    assert.equal((await peek()).calls.length, n)
    console.log(
      'PASS  Duplicate completion, Esc, Shift+Tab, existing draft and slash-command handling.',
    )
    await reset()
    await p.evaluate(() => {
      x.wait = 300
    })
    await turn(5)
    await wait(250)
    await p.keyboard.type('my own words')
    await wait(350)
    assert.equal((await peek()).text, 'my own words')
    assert.equal((await peek()).hint, false)
    await reset()
    await turn(6)
    await wait(270)
    await p.evaluate(() => state.focusedSessionId.set('B'))
    await wait(330)
    assert.equal((await peek()).hint, false)
    await p.evaluate(() => {
      x.wait = 0
      state.focusedSessionId.set('A')
    })
    await turn(7)
    await has()
    await p.evaluate(() => {
      state.busy.set(true)
    })
    await quiet()
    await p.evaluate(() => {
      state.busy.set(false)
      x.secretDraft = 'SDK-only draft'
    })
    await turn(8)
    await quiet()
    assert.doesNotMatch(JSON.stringify((await peek()).calls), /SDK-only draft/)
    console.log('PASS  Typing during generation, chat switch, busy turn, unmounted draft.')
    await p.evaluate(() => {
      x.secretDraft = null
      const d = document.createElement('div')
      d.dataset.slot = 'composer-completion-drawer'
      d.id = 'drawer'
      d.textContent = 'Choose'
      root.append(d)
    })
    await turn(9)
    await quiet()
    await p.evaluate(() => {
      drawer.remove()
      x.out = '/reset'
    })
    await turn(10)
    await quiet()
    await p.evaluate(() => {
      x.out = 'NONE'
    })
    await turn(11)
    await quiet()
    await p.evaluate(() => {
      x.out = 'sure'
      x.commands.automatic()
    })
    await turn(12)
    await quiet()
    await p.evaluate(() => x.commands.suggest())
    await has()
    await p.evaluate(() => {
      x.commands.automatic()
      x.commands.sample()
    })
    await has()
    assert.match((await peek()).calls.at(-1).args.input, /photo exporter/)
    assert.doesNotMatch(
      (await peek()).calls.at(-1).args.input,
      /organize my notes|end of the saved note/,
    )
    await p.evaluate(() => fire('n', 'A', 'message.start'))
    await quiet()
    console.log(
      'PASS  Popup, command rejection, no suggestion, automatic toggle, manual and sample, new turn.',
    )
    await p.evaluate(() => {
      document.querySelector('[data-composer-target]').dataset.composerTarget = 'tile:archive'
      state.activeSessionId.set('other')
      x.out =
        'yes please, can you group the tasks by priority and then split out the ones I can finish today?'
    })
    await turn(13)
    await has()

    await key('Escape')
    await p.evaluate(() => {
      x.history = Array.from({ length: 80 }, (_, i) => ({
        role: i % 2 ? 'assistant' : 'user',
        text: 'Context row ' + i + ' ' + 'project detail '.repeat(12),
      }))
      x.history[0].text = 'Remember the original goal of this photo exporter project.'
      x.out =
        'can you update the linux version too so i can switch between jpeg, png and webp from the same webui and use both GPUs for batch exports without changing the original photos?'
    })
    await turn(14)
    await has()
    const extended = JSON.parse((await peek()).calls.at(-1).args.input)
    assert.equal(extended.conversation.length, 80)
    assert.match(extended.conversation[0].text, /original goal/)
    assert.ok(JSON.stringify(extended).length > 5000)
    const longReply = await p.evaluate(() => x.out)
    assert.ok(longReply.length > 140)
    if (process.argv.includes('--preview'))
      await p.locator('#sample').screenshot({ path: path.join(__dirname, '../docs/preview.png') })
    await key('Tab')
    await wait(30)
    assert.equal((await peek()).text, longReply)
    await reset()
    await p.evaluate(() => {
      state.focusedUsage.set({ context_max: 4096 })
      x.history[5].text = 'Explicit earlier priority constraints for the checklist'
      x.out = 'do the linux version too\nand keep the old presets'
    })
    await turn(15)
    await has()
    const reduced = JSON.parse((await peek()).calls.at(-1).args.input)
    assert.ok(reduced.partialHistory)
    assert.ok(reduced.conversation.length < 80)
    assert.match(reduced.conversation[0].text, /original goal/)
    assert.match(reduced.conversation.at(-1).text, /group them by priority/)
    await key('Tab')
    await wait(30)
    assert.match((await peek()).text, /too\nand keep/)
    await reset()
    console.log(
      'PASS  Long and multiline replies, 80-message history, small model window and full Tab insertion.',
    )
    await p.evaluate(() => {
      x.settings = { user_profile_enabled: false }
      state.focusedUsage.set({ context_max: 32768 })
    })
    await turn(16)
    await has()
    let input = (await peek()).calls.at(-1).args.input
    assert.match(input, /two GPUs/)
    assert.doesNotMatch(input, /web UI on both/)
    await p.evaluate(() => x.commands.memory())
    const before = (await peek()).calls.length
    await turn(17)
    await has()
    const noMemory = (await peek()).calls.slice(before)
    assert.deepEqual(
      noMemory.map((c) => c.m),
      ['session.history', 'llm.oneshot'],
    )
    assert.deepEqual(JSON.parse(noMemory.at(-1).args.input).notes, [])
    await p.evaluate(() => {
      x.commands.memory()
      x.failMemory = true
    })
    await turn(18)
    await has()
    assert.deepEqual(JSON.parse((await peek()).calls.at(-1).args.input).notes, [])
    await key('Escape')
    await p.evaluate(() => {
      x.failMemory = false
      state.focusedSessionOwner.set(null)
    })
    await turn(19)
    await has()
    assert.deepEqual(JSON.parse((await peek()).calls.at(-1).args.input).notes, [])
    await p.evaluate(() =>
      state.focusedSessionOwner.set({ profile: 'secondary', connectionId: 'local' }),
    )
    await p.evaluate(() => {
      sdk.host.requestProfile = async (route, method, params) => {
        if (route.profile !== 'secondary' || route.connectionId !== 'local')
          throw Error('unexpected route')
        x.routed = (x.routed || []).concat(method)
        return sdk.host.request(method, params)
      }
    })
    await turn(20)
    await has()
    assert.deepEqual(await p.evaluate(() => x.routed), [
      'session.history',
      'config.get',
      'learning.frames',
      'learning.detail',
      'llm.oneshot',
    ])
    const previous = (await peek()).calls.length
    await p.evaluate(() => x.commands.context())
    const after = await peek()
    assert.ok(!after.calls.slice(previous).some((c) => c.m === 'llm.oneshot'))
    assert.match(after.notices.at(-1), /80 messages/)
    assert.doesNotMatch(after.notices.at(-1), /end of the saved note|two GPUs|fake-credential/)
    console.log(
      'PASS  Memory switches, unavailable memory, profile routes, count-only context check.',
    )
    await p.evaluate(() => x.dispose())
    assert.equal((await peek()).hint, false)
    assert.equal((await peek()).submits, 0)
    assert.equal((await peek()).writes.length, 3)
    assert.deepEqual(errors, [])
    console.log(
      'PASS  Split session addressing and plugin unload cleanup. No JS errors or submissions.',
    )
  } finally {
    await browser.close()
  }
}
test().catch((err) => {
  console.error(err)
  process.exitCode = 1
})
