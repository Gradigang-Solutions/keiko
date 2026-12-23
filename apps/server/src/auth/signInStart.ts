export const signInStart = `<!doctype html>
<html>
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width" />
    <title>Keiko</title>
    <style>
      :root { color-scheme: light dark; }
      body { display: grid; place-items: center; min-height: 100dvh; margin: 0; }
      div { width: 28px; height: 28px; border: 3px solid; border-inline-end-color: transparent; border-radius: 50%; opacity: 0.4; animation: turn 1s linear infinite; }
      @keyframes turn { to { transform: rotate(1turn); } }
    </style>
  </head>
  <body>
    <div></div>
    <script>
      const go = () => location.replace('/app-sign-in' + location.search)
      const updated = async () => {
        const kept = await navigator.serviceWorker?.getRegistration('/')
        await kept?.update()
        const next = kept?.installing ?? kept?.waiting
        if (!next) return
        await new Promise((done) => {
          next.addEventListener('statechange', () => {
            if (next.state === 'activated' || next.state === 'redundant') done()
          })
        })
      }
      const enough = new Promise((done) => setTimeout(done, 60000))
      Promise.race([updated(), enough]).then(go, go)
    </script>
  </body>
</html>
`
