import {Box, Text, render, useApp, useInput, usePaste, useStdin} from "ink"
import {type FC, StrictMode, useEffect, useState} from "react"

type SupportStatus = "YES" | "PARTIAL" | "NO" | "DEPENDS"

type InputKey = {
  backspace?: boolean
  capsLock?: boolean
  ctrl?: boolean
  delete?: boolean
  downArrow?: boolean
  end?: boolean
  escape?: boolean
  eventType?: string
  home?: boolean
  hyper?: boolean
  leftArrow?: boolean
  meta?: boolean
  numLock?: boolean
  pageDown?: boolean
  pageUp?: boolean
  return?: boolean
  rightArrow?: boolean
  shift?: boolean
  super?: boolean
  tab?: boolean
  upArrow?: boolean
}

type InputEvent = {
  count: number
  flags: string[]
  input: string
  note: string
}

type PasteEvent = {
  count: number
  lineCount: number
  text: string
}

type RawEvent = {
  count: number
  hex: string
  size: number
  text: string
}

type CapabilityRow = {
  note: string
  status: SupportStatus
  title: string
}

const maxLogCount = 5

const appendLog = (currentLogs: readonly string[], line: string): string[] => {
  return [line, ...currentLogs].slice(0, maxLogCount)
}

const escapeText = (value: string): string => {
  return JSON.stringify(value)
}

const formatBuffer = (data: Buffer): {hex: string; size: number; text: string} => {
  const hex = [...data.values()]
    .map((value) => value.toString(16).padStart(2, "0"))
    .join(" ")

  return {
    hex: hex || "(empty)",
    size: data.byteLength,
    text: escapeText(data.toString("utf8")),
  }
}

const collectFlags = (key: InputKey): string[] => {
  const flags: string[] = []

  if (key.leftArrow) {
    flags.push("leftArrow")
  }

  if (key.rightArrow) {
    flags.push("rightArrow")
  }

  if (key.upArrow) {
    flags.push("upArrow")
  }

  if (key.downArrow) {
    flags.push("downArrow")
  }

  if (key.return) {
    flags.push("return")
  }

  if (key.escape) {
    flags.push("escape")
  }

  if (key.tab) {
    flags.push("tab")
  }

  if (key.backspace) {
    flags.push("backspace")
  }

  if (key.delete) {
    flags.push("delete")
  }

  if (key.home) {
    flags.push("home")
  }

  if (key.end) {
    flags.push("end")
  }

  if (key.pageUp) {
    flags.push("pageUp")
  }

  if (key.pageDown) {
    flags.push("pageDown")
  }

  if (key.ctrl) {
    flags.push("ctrl")
  }

  if (key.meta) {
    flags.push("meta")
  }

  if (key.shift) {
    flags.push("shift")
  }

  if (key.super) {
    flags.push("super")
  }

  if (key.hyper) {
    flags.push("hyper")
  }

  if (key.capsLock) {
    flags.push("capsLock")
  }

  if (key.numLock) {
    flags.push("numLock")
  }

  if (key.eventType) {
    flags.push(`eventType=${key.eventType}`)
  }

  return flags
}

const buildInputNote = (input: string, key: InputKey, pasteHookEnabled: boolean): string => {
  if (key.upArrow || key.downArrow || key.leftArrow || key.rightArrow) {
    return "方向键可直接由 useInput 解析。"
  }

  if (key.return || key.escape || key.tab || key.backspace || key.delete) {
    return "常见控制键有专门字段，可直接判断。"
  }

  if (key.home || key.end || key.pageUp || key.pageDown) {
    return "导航类特殊键可直接判断。"
  }

  if (input.length > 1) {
    return pasteHookEnabled
      ? "出现多字符 input，通常说明终端把一段内容直接交给 useInput。"
      : "当前更像整段文本输入；关闭 usePaste 后，paste 常会这样一次性进入 useInput。"
  }

  if (key.ctrl || key.meta || key.shift || key.super || key.hyper) {
    return "组合键可看到 modifier；能否细分，取决于终端是否支持增强协议。"
  }

  if (input) {
    return "普通可打印字符会直接进入 useInput。"
  }

  return "没有文本 input。若界面无变化，常见原因是该键没有被高层 API 直接暴露。"
}

const getCapabilityRows = (pasteHookEnabled: boolean): CapabilityRow[] => {
  return [
    {
      title: "普通可打印字符",
      status: "YES",
      note: "字母、数字、空格、常见符号，会直接进 useInput。",
    },
    {
      title: "方向键",
      status: "YES",
      note: "left/right/up/down 有专门字段。",
    },
    {
      title: "Enter / Esc / Tab / Backspace / Delete",
      status: "YES",
      note: "都能从 key 字段直接判断。",
    },
    {
      title: "Home / End / PageUp / PageDown",
      status: "YES",
      note: "导航键可直接判断。",
    },
    {
      title: "Ctrl / Meta / Shift 组合键",
      status: "PARTIAL",
      note: "modifier 能看到；更细区分依赖终端协议。",
    },
    {
      title: "Paste",
      status: "PARTIAL",
      note: pasteHookEnabled
        ? "当前 usePaste=ON。粘贴优先走 usePaste，不走 useInput。"
        : "当前 usePaste=OFF。整段 paste 往往只会触发 1 次 useInput。",
    },
    {
      title: "F1-F12 / 单独 Shift Ctrl Cmd / 媒体键",
      status: "DEPENDS",
      note: "常无稳定高层字段；更多要看终端 + kitty keyboard protocol。",
    },
    {
      title: "Ctrl+I vs Tab / Esc vs Ctrl+[ / Shift+Enter",
      status: "DEPENDS",
      note: "这些组合常有歧义；终端若支持 kitty protocol，区分会更好。",
    },
    {
      title: "鼠标",
      status: "NO",
      note: "不属于 useInput 范围。",
    },
  ]
}

const getStatusColor = (status: SupportStatus): string => {
  if (status === "YES") {
    return "green"
  }

  if (status === "PARTIAL") {
    return "yellow"
  }

  if (status === "NO") {
    return "red"
  }

  return "cyan"
}

const CapabilityMatrix: FC<{
  pasteHookEnabled: boolean
}> = ({pasteHookEnabled}) => {
  return (
    <Box flexDirection="column" borderStyle="round" borderColor="green">
      <Text bold>能力矩阵</Text>
      {getCapabilityRows(pasteHookEnabled).map((row) => (
        <Text key={row.title}>
          <Text color={getStatusColor(row.status)}>{row.status.padEnd(7, " ")}</Text>
          <Text> {row.title} </Text>
          <Text dimColor>{row.note}</Text>
        </Text>
      ))}
    </Box>
  )
}

const LastInputPanel: FC<{
  event: InputEvent
}> = ({event}) => {
  return (
    <Box flexDirection="column" borderStyle="round" borderColor="blue">
      <Text bold>最后一次 useInput</Text>
      <Text>count: {event.count}</Text>
      <Text>input: {escapeText(event.input)}</Text>
      <Text>flags: {event.flags.length > 0 ? event.flags.join(", ") : "(none)"}</Text>
      <Text dimColor>{event.note}</Text>
    </Box>
  )
}

const LastPastePanel: FC<{
  event: PasteEvent
  pasteHookEnabled: boolean
}> = ({event, pasteHookEnabled}) => {
  return (
    <Box flexDirection="column" borderStyle="round" borderColor="magenta">
      <Text bold>最后一次 usePaste</Text>
      <Text>enabled: {pasteHookEnabled ? "yes" : "no"}</Text>
      <Text>count: {event.count}</Text>
      <Text>lines: {event.lineCount}</Text>
      <Text>text: {escapeText(event.text)}</Text>
      <Text dimColor>
        {pasteHookEnabled
          ? "paste 被单独接走。现在看不到 useInput 收到这段文本。"
          : "hook 已关闭。若现在 paste，多半会落到 useInput。"}
      </Text>
    </Box>
  )
}

const LastRawPanel: FC<{
  event: RawEvent
  isRawModeSupported: boolean
  isTty: boolean
}> = ({event, isRawModeSupported, isTty}) => {
  return (
    <Box flexDirection="column" borderStyle="round" borderColor="yellow">
      <Text bold>最后一次原始 stdin</Text>
      <Text>
        rawModeSupported: {isRawModeSupported ? "yes" : "no"} | stdin.isTTY: {isTty ? "yes" : "no"}
      </Text>
      <Text>count: {event.count}</Text>
      <Text>bytes: {event.size}</Text>
      <Text>hex: {event.hex}</Text>
      <Text>text: {event.text}</Text>
      <Text dimColor>这一层能看到原始字节，不等于 useInput 一定能高层识别。</Text>
    </Box>
  )
}

const EventLogPanel: FC<{
  logs: readonly string[]
}> = ({logs}) => {
  return (
    <Box flexDirection="column" borderStyle="round" borderColor="gray">
      <Text bold>最近事件</Text>
      {logs.length === 0 ? (
        <Text dimColor>(empty)</Text>
      ) : (
        logs.map((log, logIndex) => <Text key={`${logIndex}-${log}`}>{log}</Text>)
      )}
    </Box>
  )
}

const App: FC = () => {
  const {exit} = useApp()
  const {stdin, isRawModeSupported} = useStdin()
  const [pasteHookEnabled, setPasteHookEnabled] = useState<boolean>(true)
  const [logs, setLogs] = useState<string[]>([
    "提示：试字母、方向键、Tab、Enter、Backspace、Home/End、PageUp/Down、Paste、Ctrl+C。",
    "控制：p=切换 usePaste，c=清日志，q=退出。",
  ])
  const [lastInputEvent, setLastInputEvent] = useState<InputEvent>({
    count: 0,
    flags: [],
    input: "",
    note: "还没收到 useInput 事件。",
  })
  const [lastPasteEvent, setLastPasteEvent] = useState<PasteEvent>({
    count: 0,
    lineCount: 0,
    text: "",
  })
  const [lastRawEvent, setLastRawEvent] = useState<RawEvent>({
    count: 0,
    hex: "(none)",
    size: 0,
    text: "\"\"",
  })

  useEffect(() => {
    const handleData = (data: Buffer | string): void => {
      const chunk = Buffer.isBuffer(data) ? data : Buffer.from(data)
      const formatted = formatBuffer(chunk)

      setLastRawEvent((currentEvent) => ({
        count: currentEvent.count + 1,
        hex: formatted.hex,
        size: formatted.size,
        text: formatted.text,
      }))
      setLogs((currentLogs) =>
        appendLog(
          currentLogs,
          `[stdin] ${formatted.hex} | ${formatted.text}`,
        ),
      )
    }

    stdin.on("data", handleData)

    return () => {
      stdin.off("data", handleData)
    }
  }, [stdin])

  usePaste(
    (value) => {
      setLastPasteEvent((currentEvent) => ({
        count: currentEvent.count + 1,
        lineCount: value.split(/\r?\n/).length,
        text: value,
      }))
      setLogs((currentLogs) => appendLog(currentLogs, `[usePaste] ${escapeText(value)}`))
    },
    {isActive: pasteHookEnabled},
  )

  useInput((input, key) => {
    const flags = collectFlags(key)
    const note = buildInputNote(input, key, pasteHookEnabled)

    setLastInputEvent((currentEvent) => ({
      count: currentEvent.count + 1,
      flags,
      input,
      note,
    }))
    setLogs((currentLogs) =>
      appendLog(
        currentLogs,
        `[useInput] input=${escapeText(input)} flags=${flags.length > 0 ? flags.join(",") : "(none)"}`,
      ),
    )

    if (!key.ctrl && !key.meta && !key.shift && input === "q") {
      exit()
      return
    }

    if (!key.ctrl && !key.meta && !key.shift && input === "p") {
      setPasteHookEnabled((currentValue) => !currentValue)
      setLogs((currentLogs) => appendLog(currentLogs, "[app] toggle usePaste"))
      return
    }

    if (!key.ctrl && !key.meta && !key.shift && input === "c") {
      setLogs([])
    }
  })

  return (
    <Box flexDirection="column">
      <Text bold>Ink useInput capability probe</Text>
      <Text dimColor>
        q=exit | p=toggle usePaste | c=clear log | render 请求 kittyKeyboard auto + reportEventTypes
      </Text>
      <Text color={isRawModeSupported && "isTTY" in stdin && stdin.isTTY ? "green" : "red"}>
        {isRawModeSupported && "isTTY" in stdin && stdin.isTTY
          ? "当前终端支持 raw mode，特殊键测试更可信。"
          : "当前终端缺 raw mode 或不是 TTY，部分特殊键结果会失真。"}
      </Text>
      <Text color={pasteHookEnabled ? "magenta" : "yellow"}>
        usePaste={pasteHookEnabled ? "ON" : "OFF"} | ON=paste 走 usePaste | OFF=paste 往往整段进 useInput
      </Text>
      <Text dimColor>如果按了键完全没反应，通常就是：useInput 没直接暴露它，或终端没提供足够信息。</Text>
      <CapabilityMatrix pasteHookEnabled={pasteHookEnabled} />
      <Box>
        <Box flexGrow={1} marginRight={1}>
          <LastInputPanel event={lastInputEvent} />
        </Box>
        <Box flexGrow={1}>
          <LastPastePanel event={lastPasteEvent} pasteHookEnabled={pasteHookEnabled} />
        </Box>
      </Box>
      <LastRawPanel
        event={lastRawEvent}
        isRawModeSupported={isRawModeSupported}
        isTty={"isTTY" in stdin && stdin.isTTY}
      />
      <EventLogPanel logs={logs} />
    </Box>
  )
}

render(
  <StrictMode>
    <App />
  </StrictMode>,
  {
    exitOnCtrlC: false,
    kittyKeyboard: {
      flags: ["disambiguateEscapeCodes", "reportEventTypes"],
      mode: "auto",
    },
  },
)
