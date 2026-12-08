; Inno Setup script: packs build\ (Node.js runtime, built app, sample data, launcher) into one installer.
#ifndef AppVersion
  #define AppVersion "1.0.0"
#endif
#define AppName "Price Change Explainer Extended"
#define DataFolder "PriceChangeExplainerExtended"

[Setup]
AppId={{829017FE-A6CC-4F08-99CA-08F2A5B2744B}
AppName={#AppName}
AppVersion={#AppVersion}
AppPublisher=Price Change Explainer (capstone project)
DefaultDirName={autopf}\PriceChangeExplainerExtended
DefaultGroupName={#AppName}
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir=..\dist
OutputBaseFilename=PriceChangeExplainerExtended-Setup-{#AppVersion}
Compression=lzma2
SolidCompression=yes
WizardStyle=modern
CloseApplications=yes
LicenseFile=..\LICENSE
UninstallDisplayName={#AppName}

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Shortcuts:"

[Files]
Source: "..\build\*"; DestDir: "{app}"; Excludes: "app\sample_data\*"; Flags: recursesubdirs createallsubdirs ignoreversion
Source: "..\build\app\sample_data\*"; DestDir: "{app}\app\sample_data"; Attribs: readonly; Flags: recursesubdirs createallsubdirs ignoreversion overwritereadonly uninsremovereadonly

[Icons]
Name: "{group}\{#AppName}"; Filename: "{app}\node\node.exe"; Parameters: "--disable-warning=ExperimentalWarning ""{app}\launcher.mjs"""; WorkingDir: "{app}"
Name: "{group}\Uninstall {#AppName}"; Filename: "{uninstallexe}"
Name: "{autodesktop}\{#AppName}"; Filename: "{app}\node\node.exe"; Parameters: "--disable-warning=ExperimentalWarning ""{app}\launcher.mjs"""; WorkingDir: "{app}"; Tasks: desktopicon

[Run]
Filename: "{app}\node\node.exe"; Parameters: "--disable-warning=ExperimentalWarning ""{app}\launcher.mjs"""; WorkingDir: "{app}"; Description: "Start {#AppName} now"; Flags: postinstall nowait skipifsilent

[Code]
// Uninstalling asks "Also remove my data?" with No as the default
procedure CurUninstallStepChanged(CurUninstallStep: TUninstallStep);
var
  DataDir: String;
begin
  if CurUninstallStep = usPostUninstall then
  begin
    DataDir := ExpandConstant('{userappdata}\{#DataFolder}');
    if DirExists(DataDir) then
      if MsgBox('Also remove my data?' #13#10 #13#10 +
                'This deletes your settings (including your AI key), the database with all accounts, submissions and the audit trail, and the backups in:' #13#10 +
                DataDir, mbConfirmation, MB_YESNO or MB_DEFBUTTON2) = IDYES then
        DelTree(DataDir, True, True, True);
  end;
end;
