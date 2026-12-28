# El Jurado 0.3.1 — beta privada

Prototipo web de mediación orientativa. No determina hechos, culpabilidad ni sustituye ayuda profesional.

## Despliegue de prueba

Importar el repositorio en Vercel como proyecto Other, sin comando de compilación. Configurar como variables privadas del servidor (primero en Preview):

- `OPENAI_API_KEY`: clave del proyecto de API. Nunca publicarla en GitHub ni compartirla por chat.
- `JURADO_BETA_CODE`: código de invitación aleatorio, de 16 a 280 caracteres (preferiblemente 32 o más), distinto de la clave de OpenAI.
- `OPENAI_MODEL` (opcional): modelo disponible en la cuenta con soporte de Structured Outputs en Responses; predeterminado `gpt-5-mini`.

Desplegar de nuevo. Sin ambas claves configuradas, la API no hará solicitudes de pago. Compartir el código de prueba solamente con usuarios autorizados. No reutilizar el código como contraseña.

Hay validación de entradas y respuestas, tiempo máximo para la llamada externa y límite de tokens de salida. El código de invitación NO equivale a un limitador distribuido: antes de abrir acceso al público, configurar autenticación o límites persistentes de solicitudes, revisar cuotas y gastos reales, privacidad y tratamiento de datos, y hacer pruebas de integración.

## Alternativa gratuita (solo Preview privada)

- `JURADO_AI_PROVIDER=groq` selecciona Groq explícitamente. No hay fallback a OpenAI.
- `GROQ_API_KEY`: clave privada de una cuenta en el plan gratuito, sin método de pago ni actualización a un plan de pago. Configurar como Secret solo en Preview, rama `beta-0.3.1`.
- El modelo de prueba es `openai/gpt-oss-20b`, sujeto a la cuota gratuita de Groq. Si se agota, la aplicación devuelve un error y no reintenta automáticamente.
- Mantener `JURADO_BETA_CODE`. No usar datos personales ni relatos reales; únicamente casos ficticios durante esta beta. Revisar la privacidad, calidad y límites de cualquier proveedor antes de un lanzamiento público.
- `JURADO_AI_PROVIDER=openai` (por defecto) conserva la integración anterior, con su clave y modelo ya configurados. No activar si no se ha autorizado gasto.

## Pruebas

Ejecutar `npm test` con Node.js 22 o superior. Las pruebas utilizan respuestas simuladas de IA y no requieren una clave real ni generan gasto. Verificar en una URL de Preview un caso ficticio normal, un caso de riesgo y errores de configuración, sin utilizar información personal. Configurar presupuestos y avisos en el proveedor antes de activar la prueba real; un aviso de gasto no implica un corte automático.
