Option Explicit

Dim fso, shell, appDir, url, i
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

appDir = fso.GetParentFolderName(WScript.ScriptFullName)
url = "http://127.0.0.1:18080"

Function IsUp(u)
  Dim req, ok
  ok = False
  On Error Resume Next
  Set req = CreateObject("WinHttp.WinHttpRequest.5.1")
  req.SetTimeouts 300, 300, 300, 300
  req.Open "GET", u, False
  req.Send
  If Err.Number = 0 Then ok = True
  Err.Clear
  On Error GoTo 0
  IsUp = ok
End Function

Sub KillOldServer()
  Dim wmi, procs, proc, cl
  On Error Resume Next
  Set wmi = GetObject("winmgmts:{impersonationLevel=impersonate}!\\.\root\cimv2")
  Set procs = wmi.ExecQuery("SELECT ProcessId, CommandLine FROM Win32_Process WHERE Name='node.exe'")
  For Each proc In procs
    If Not IsNull(proc.CommandLine) Then
      cl = CStr(proc.CommandLine)
      If InStr(1, cl, "ark.js", 1) > 0 And InStr(1, cl, " ui", 1) > 0 Then
        proc.Terminate()
      End If
    End If
  Next
  On Error GoTo 0
End Sub

KillOldServer
WScript.Sleep 600
shell.CurrentDirectory = appDir
shell.Run "node bin\ark.js ui --port 18080 --open", 0, False
For i = 1 To 30
  WScript.Sleep 500
  If IsUp(url) Then Exit For
Next
If Not IsUp(url) Then
  MsgBox "Ark workbench failed to start (port 18080)." & vbCrLf & vbCrLf & "Double-click start-ui.bat in the ark-cli folder to see the error, then send a screenshot.", vbExclamation, "Ark Workbench"
End If
