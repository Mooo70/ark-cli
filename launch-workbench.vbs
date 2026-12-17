Option Explicit

Dim fso, shell, appDir, url, running, http
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")

appDir = fso.GetParentFolderName(WScript.ScriptFullName)
url = "http://127.0.0.1:5299"
running = False

On Error Resume Next
Set http = CreateObject("WinHttp.WinHttpRequest.5.1")
http.SetTimeouts 300, 300, 300, 300
http.Open "GET", url, False
http.Send
If Err.Number = 0 Then
  running = True
End If
Err.Clear
On Error GoTo 0

If running Then
  shell.Run url, 1, False
Else
  shell.CurrentDirectory = appDir
  shell.Run "node bin\ark.js ui --port 5299 --open", 0, False
End If
