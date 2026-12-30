# Pi Cleanup

A [Pi](https://pi.dev) extension that asks the agent to put temporary files in a scratch folder of its session.
`/cleanup` has the agent remove the session’s leftovers, then exits Pi.

```text
%TEMP%\pi\<session-id>\YYYY-MM-DD-task   # Windows
$TMPDIR/pi/<session-id>/YYYY-MM-DD-task  # macOS, and Linux when TMPDIR is set
/tmp/pi/<session-id>/YYYY-MM-DD-task     # Linux otherwise
```

## Install

```sh
pi install git:github.com/vadimtrifonov/pi-cleanup
```

## How it works

- **`/cleanup`:** the agent removes its leftovers from the session, including the scratch folder.
  Pi exits once the agent reports nothing left and the folder is gone; otherwise it stays open with what could not be removed.
- **Forks:** the agent leaves everything created before the fork to the parent session.

## Limits

- Pi saves its own output files (`pi-bash-*`, `pi-powershell-*`, `pi-codemode-*`) directly in the temp folder, and some can remain after cleanup.
