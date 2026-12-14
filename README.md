# Noche de luces

Estampa navideña interactiva hecha con **Three.js** y **Vite**. Un gran abeto iluminado preside un claro nevado mientras un tren de juguete completa su ronda, los regalos esperan bajo las ramas y la nieve no deja de caer.

Todo lo que se ve (abeto, adornos, regalos, tren, vía, bosque, montañas, cielo, luna, nieve y humo) se genera por código: no hay modelos, texturas ni audio externos.

## Cómo verla

Necesitas Node.js 20 o superior.

```bash
npm install
npm run dev
```

Abre la dirección que indique Vite (normalmente `http://localhost:5173`).

Para generar la versión de producción:

```bash
npm run build
npm run preview
```

El resultado queda en `dist/` y usa rutas relativas, así que puede publicarse en cualquier subcarpeta de un servidor estático.

## Controles

| Acción | Cómo |
| --- | --- |
| Girar alrededor del claro | Arrastra con el ratón o desliza un dedo |
| Acercar o alejar | Rueda del ratón o pinza en pantalla táctil |
| Pausar / reanudar | Botón **Pausar** o tecla `Espacio` |
| Encender / silenciar la música | Botón **Música** o tecla `M` |
| Cambiar de vista | Botón **Vista** o tecla `V` (El claro → El abeto → El tren) |

La cámara gira sola muy despacio cuando no la estás usando y se detiene en cuanto interactúas.

## Detalles de la escena

- **Abeto procedural**: 13 pisos de ramas con ramillas laterales, núcleo de sombra, nieve posada en las ramas, falda de terciopelo con ribete dorado, 86 bolas (metálicas y nacaradas), dos guirnaldas de cuentas y 262 bombillas con parpadeo propio. La estrella superior es una malla extruida con bisel que siempre mira a cámara.
- **Regalos**: 23 cajas y sombrereras con papeles estampados dibujados en canvas (estrellas, rayas, cuadros, lunares, copos), lazos, cintas y montículos de nieve.
- **Tren**: locomotora de vapor, ténder con carbón, vagón de regalos y vagón de arbolitos. Las ruedas giran en proporción a su radio, las bielas acompañan el giro, el faro proyecta un haz que barre la nieve y la chimenea suelta humo.
- **Nieve**: 4.600 copos animados en la GPU con caída diagonal, vaivén y distintos tamaños, más destellos intermitentes sobre el manto.
- **Entorno**: cielo con degradado y banda estrellada, luna fija en el orbe celeste (siempre el elemento más lejano: se pinta dentro del shader del cielo, antes que montañas y bosque, y se oculta tras ellas si la cámara las alinea), cordillera lejana, 132 abetos instanciados, tres farolas de hierro forjado y un cartel de madera de «Polo Norte».
- **Música**: caja de música sintetizada con Web Audio API que interpreta *Noche de Paz* (melodía tradicional de dominio público) en su versión de 12 compases en 6/8, a tempo muy pausado de nana (40 negras con puntillo; cada compás dura 3,0 s y el bucle completo 36,0 s), con el ritmo punteado de la partitura, acordes suaves y reverberación generada. Las notas se programan sobre tiempos absolutos de Web Audio, no con temporizadores, para que el pulso no se desplace. Solo empieza si pulsas el botón o la tecla `M`.

## Interfaz y accesibilidad

- Tipografías **Cormorant Garamond** y **Jost** empaquetadas en local con `@fontsource` (sin peticiones a terceros).
- Diseño adaptable a móvil, tableta, portátil y pantallas ultraanchas; el encuadre recalcula el campo de visión y la distancia según la proporción.
- Botones con nombres accesibles, estados `aria-pressed`, atajos de teclado, región `aria-live` para anuncios y foco visible.
- Con `prefers-reduced-motion` activado se desactivan las animaciones de la interfaz y la escena arranca en pausa.
- Si el navegador no puede iniciar WebGL, el cargador muestra un aviso en lugar de quedarse colgado.

## Estructura

```
index.html
src/
  main.js                 Arranque, cargador y control de la interfaz
  style.css               Estilos, marco de estampa, cargador y adaptación
  audio/musicBox.js       Caja de música procedural (Web Audio)
  scene/
    ChristmasWorld.js     Escena, cámara, órbitas, vistas, bloom y bucle
    environment.js        Cielo, estrellas, luna, montañas, bosque, suelo, farolas y cartel
    tree.js               Abeto, adornos, guirnaldas, luces y estrella
    gifts.js              Regalos, lazos y papeles estampados
    train.js              Vía, locomotora, vagones, humo y luces
    snow.js               Nieve en GPU y destellos en el suelo
    utils.js              Texturas procedurales y utilidades
```

## Notas técnicas

- Render con `EffectComposer`: render HDR a `HalfFloat`, MSAA 4x, `UnrealBloomPass`, `OutputPass` (ACES Filmic) y un pase final de viñeta, contraste tonal y grano.
- Sombras PCF de 2048 px proyectadas por la luna; el resto de luces son puntuales y foco sin sombras para mantener el rendimiento.
- El entorno de reflejos para los materiales metálicos se genera con `PMREMGenerator` a partir de un mapa equirectangular pintado en canvas.
- La bóveda celeste y las estrellas siguen a la cámara trasladándose sin girar; la luna es una dirección fija (`MOON_AZIMUTH`, `MOON_ELEVATION`) proyectada en el shader del cielo, de modo que no depende de la posición ni del zoom de la cámara y queda siempre por detrás del resto de la escena.
- La escena se pausa sola cuando la pestaña queda oculta y se reanuda al volver.
