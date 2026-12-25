@echo off
cd /d "%~dp0"
echo Step 1: rotor profiles (needs Python and numpy: python -m pip install numpy trimesh)
python scripts\generate_screw_profiles_4_6.py --force --stl
if errorlevel 1 goto fail
echo Step 2: 3D model with Python only
python scripts\make_glb_python.py
if errorlevel 1 goto fail
set BLENDER=C:\Program Files\Blender Foundation\Blender 5.2\blender.exe
if exist "%BLENDER%" (
  echo Step 3: Blender 5.2 pipeline found, building the higher-quality model with your SolidWorks STL files where present
  "%BLENDER%" -b --python scripts\prep_screw_element.py -- --exports cad\exports --out public\models\compressor_cutaway.glb
) else (
  echo Blender not found at the default path. Step 3 skipped: the Python-built model is already in place.
)
echo Done. Press Ctrl+F5 in the browser to reload the model.
pause
exit /b 0
:fail
echo A step failed. Read the message above.
pause
exit /b 1
