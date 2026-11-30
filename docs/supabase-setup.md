# Cuentas SPORTSLAB — integración inicial del frontend

## Archivos añadidos

- \`supabase-config.js\`: URL del proyecto Supabase y clave publicable del cliente.
- \`auth.js\`: registro, inicio/cierre de sesión, restauración de sesión y consulta de estado Premium.
- El HTML añade el botón **Cuenta** y el cuadro de acceso. No se modifica \`app.js\`.

## Configuración necesaria

En \`supabase-config.js\`, completar:

- \`supabaseUrl\`: Project URL del proyecto Supabase.
- \`supabasePublishableKey\`: clave publicable (o anon legacy) del proyecto.

La clave publicable está diseñada para exponerse en clientes. No usar nunca una clave \`service_role\` ni una \`secret\` aquí. La seguridad de datos depende de RLS y de la autorización del backend.

## Servicios que deben existir en Supabase

1. Ejecutar \`database/schema.sql\` del repositorio privado \`sportslab-core\`.
2. Desplegar la Edge Function \`account-status\`.
3. Verificar la función con usuario Free, usuario Premium y sesión expirada.
4. Confirmar el flujo de correo de registro según la configuración de Auth.

## Comportamiento seguro

- Sin URL o clave pública, el formulario queda deshabilitado y la web NFL continúa funcionando.
- Con configuración, el usuario puede registrarse, iniciar y cerrar sesión.
- Tras iniciar sesión, el frontend consulta \`account-status\`.
- Si la consulta de permisos falla, la interfaz muestra estado sin verificar y no activa Premium.
- Ocultar botones no protege funciones Premium. Cada endpoint Premium futuro debe validar sesión y derecho del lado servidor.

## Pruebas pendientes

Este cambio es código fuente preparado para conectar, no una integración desplegada. La prueba real requiere un proyecto Supabase, ejecutar el esquema y desplegar la función.
