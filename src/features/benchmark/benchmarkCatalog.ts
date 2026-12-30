import type {
  BenchmarkCategory,
  BenchmarkCategoryId,
  BenchmarkTemplate,
} from '../../types/benchmark';
import type { BadgeTone } from '../../components/common/Badge';

export const BENCHMARK_CATEGORIES: readonly BenchmarkCategory[] = [
  {
    id: 'es-neutral',
    label: 'Español neutro',
    description: 'Frases claras con vocabulario general y pronunciación estándar.',
    accent: 'mint',
  },
  {
    id: 'es-chile',
    label: 'Español chileno',
    description: 'Ritmo, entonación y giros propios del español de Chile.',
    accent: 'blue',
  },
  {
    id: 'chile-slang',
    label: 'Modismos chilenos',
    description: 'Léxico coloquial: cachai, al tiro, filete, pato, harto…',
    accent: 'violet',
  },
  {
    id: 'programming',
    label: 'Programación',
    description: 'Términos técnicos en español con identificadores en inglés.',
    accent: 'mint',
  },
  {
    id: 'english-tech',
    label: 'Inglés técnico',
    description: 'Code-switching: palabras y marcas técnicas en inglés dentro de español.',
    accent: 'amber',
  },
  {
    id: 'fast-speech',
    label: 'Habla rápida',
    description: 'Locución acelerada para observar omisiones e inserciones.',
    accent: 'rose',
  },
  {
    id: 'slow-speech',
    label: 'Habla lenta',
    description: 'Locución pausada, con pausas marcadas entre grupos fónicos.',
    accent: 'blue',
  },
  {
    id: 'long-phrases',
    label: 'Frases largas',
    description: 'Textos extensos para evaluar contexto, memoria y coherencia global.',
    accent: 'violet',
  },
  {
    id: 'noise',
    label: 'Ruido ambiental',
    description: 'Grabaciones con ruido de fondo: ventilador, calle, música suave.',
    accent: 'amber',
  },
];

export const BENCHMARK_TEMPLATES: Record<BenchmarkCategoryId, BenchmarkTemplate> = {
  'es-neutral': {
    category: 'es-neutral',
    text: 'Hola, esta es una prueba de reconocimiento de voz local con TinyASR. El audio nunca sale del navegador.',
    tip: 'Graba en un lugar silencioso, a volumen normal y a unos 20 cm del micrófono.',
  },
  'es-chile': {
    category: 'es-chile',
    text: '¿Cachai que el micrófono se escucha súper bien? Mañana vamos a la feria temprano para comprar fruta.',
    tip: 'Intenta una entonación natural chilena; no exageres el acento para que la prueba sea representativa.',
  },
  'chile-slang': {
    category: 'chile-slang',
    text: 'Quedé pato con la prueba, pero al tiro le puse harto empeño y el resultado quedó filete.',
    tip: 'Los modismos suelen escribirse distinto a como suenan: revisa la referencia antes de calcular el WER.',
  },
  programming: {
    category: 'programming',
    text: 'En TypeScript, el hook useReducer maneja el estado del grabador y TinyASR se ejecuta en un Web Worker.',
    tip: 'Pronuncia los identificadores tal como los dirías en una reunión técnica.',
  },
  'english-tech': {
    category: 'english-tech',
    text: 'Ejecuté TinyASR con WebAssembly en el navegador usando un Web Worker y un AudioWorklet.',
    tip: 'Observa cómo TinyASR escribe las palabras inglesas dentro de una frase en español.',
  },
  'fast-speech': {
    category: 'fast-speech',
    text: 'Dale, apúrate, que el modelo ya cargó y tenemos que probar el reconocimiento ahora mismo.',
    tip: 'Habla rápido pero inteligible; repite la prueba a distintas velocidades si quieres comparar.',
  },
  'slow-speech': {
    category: 'slow-speech',
    text: 'Hoy vamos a probar, con calma, cada palabra de esta frase.',
    tip: 'Haz pausas breves entre grupos fónicos; TinyASR usa full-context y VAD en la pasada de archivo.',
  },
  'long-phrases': {
    category: 'long-phrases',
    text: 'El laboratorio permite grabar audio, transcribirlo localmente con TinyASR y comparar el resultado contra una referencia. Cada ejecución guarda su duración, su tiempo de inferencia y su tasa de error de palabras, de modo que puedes repetir la prueba y observar cómo cambia la precisión.',
    tip: 'Una frase larga tarda más en decodificarse; revisa RTF y WER por separado.',
  },
  noise: {
    category: 'noise',
    text: 'Esta frase está pensada para grabarla con ruido ambiental de fondo, por ejemplo un ventilador o música suave.',
    tip: 'Anota en el nombre de la prueba qué ruido usaste para poder reproducir la condición.',
  },
};

export function getBenchmarkCategory(id: BenchmarkCategoryId): BenchmarkCategory {
  return BENCHMARK_CATEGORIES.find((category) => category.id === id) ?? BENCHMARK_CATEGORIES[0]!;
}

export function categoryLabel(id: string | undefined): string {
  if (!id) return 'Sin categoría';
  return BENCHMARK_CATEGORIES.find((category) => category.id === id)?.label ?? id;
}

export function categoryTone(id: string | undefined): BadgeTone {
  const category = BENCHMARK_CATEGORIES.find((item) => item.id === id);
  switch (category?.accent) {
    case 'mint':
      return 'accent';
    case 'blue':
      return 'blue';
    case 'amber':
      return 'amber';
    case 'rose':
      return 'rose';
    case 'violet':
      return 'violet';
    default:
      return 'neutral';
  }
}
