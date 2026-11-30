# SPORTSLAB — Gridiron Lab (NFL Analytics)

**Gridiron Lab** es la división de análisis NFL dentro de **SPORTSLAB**, una plataforma deportiva modular.

Este repositorio contiene el sitio de Gridiron Lab y su motor público de estadísticas NFL. La marca de plataforma es SPORTSLAB; la experiencia de fútbol americano conserva el nombre Gridiron Lab.

## Estadísticas y definiciones

- **Yardas totales ofensivas:** yardas netas de pase (yardas de pase menos yardas perdidas en capturas) + yardas terrestres. Las yardas recibidas se calculan aparte y nunca se suman otra vez al total.
- **Primeros downs totales:** suma de primeros downs por carrera, pase y penalización. La defensiva muestra las mismas categorías concedidas.
- **Conversión de downs:** conversiones / intentos para 3rd y 4th down.
- **Regular y playoffs:** se calculan por separado (\`REG\` y \`POST\`) para evitar mezclar estadísticas entre tipos de temporada.
- **Equipos por temporada:** se construyen a partir de los calendarios de esa temporada; no se crean equipos históricos ficticios ni duplicados por alias.
- **Ordenamiento:** pulsa un encabezado para alternar orden ascendente/descendente.

## Actualizar datos

1. Sube los archivos del repositorio conservando las rutas.
2. En GitHub abre **Actions → Update NFL data → Run workflow** para ejecutar una actualización manual.
3. Comprueba que el workflow termine en verde. El workflow de Pages vuelve a publicar el sitio cuando la actualización concluye correctamente.

El workflow también se ejecuta automáticamente durante la temporada. La generación puede tardar porque descarga datos play-by-play de cada temporada desde 1999.

## Pruebas locales

\`\`\`bash
python -m py_compile scripts/update_nfl_data.py tests/test_stats.py
python tests/test_stats.py
node --check app.js
\`\`\`

La prueba incluida usa datos sintéticos y valida las fórmulas principales sin requerir conexión a internet.

## Protección del motor NFL

Los cambios de marca se limitan a presentación y documentación. No deben modificarse como parte de una migración visual:

- \`data/nfl.json\` ni \`data/pbp_team_summaries/\`
- \`scripts/update_nfl_data.py\`
- \`.github/workflows/update-nfl-data.yml\`
- \`.github/workflows/pages.yml\`
- Los cálculos y módulos de \`app.js\`

La integración de cuentas y funciones Premium se desarrolla aparte en el backend privado de SPORTSLAB.
