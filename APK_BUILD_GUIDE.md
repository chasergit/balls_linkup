# Инструкция по сборке Android APK через Capacitor v9 и GitHub Actions

Готовый шаблон-задание для нейросети, чтобы настроить сборку любого веб-приложения или игры в Android APK через GitHub Actions (`.github/workflows/android-apk.yml`).

---

## 1. Web-сборка и конфигурация

- В `vite.config.js` задай `base: './'`. Все ассеты подключай через `new URL('./assets/...', import.meta.url).href` (без папки `public/` и абсолютных путей `/assets/...`).
- В `index.html` добавь `viewport-fit=cover`, а в CSS учитывай безопасные отступы (`env(safe-area-inset-*)`).
- Если отступы безопасной зоны нужны в JS/Canvas, считывай их через скрытый элемент с `padding: env(safe-area-inset-*)` и `getComputedStyle(...)`, а не через CSS-переменные (`getPropertyValue('--sat')` возвращает невычисленную строку `env(...)`).
- На экранах HiDPI / Retina / Android (`devicePixelRatio > 1`) при отрисовке кэшированного `<canvas>` всегда явно передавай логические размеры `ctx.drawImage(cache, 0, 0, viewW, viewH)`.
- Создай `capacitor.config.json` с `appId`, `appName`, `webDir: "dist"`, `backgroundColor` и `"android": { "allowMixedContent": false }`.
- Установи `@capacitor/core`, `@capacitor/android`, `@capacitor/cli`. Папку `android/` в репозиторий не коммить — она генерируется в CI.

## 2. Звук и жизненный цикл (для игр)

- Для коротких SFX без задержки добавь нативный плагин `android-native/SoundPoolPlugin.java` (`SoundPool` для SFX + `MediaPlayer` для фоновой музыки), зарегистрируй его в `MainActivity.java` перед `super.onCreate(savedInstanceState)` и включи `EdgeToEdge.enable(this)`.
- Для игр только в портретном режиме пропиши `android:screenOrientation="portrait"` у `MainActivity` в `android/app/src/main/AndroidManifest.xml` (патчем в CI после `npx cap add android`).
- В `MediaPlayer` обязательно очищай слушатели и вызывай `release()` (с обнулением `musicPlayer`) в `onError`, в `catch` при инициализации и в `handleOnDestroy()`.
- В `handleOnPause()` / `handleOnResume()` приостанавливай и возобновляй `SoundPool` и музыку (`autoPause` / `autoResume`).
- На фронте оставь автоматический fallback на Web Audio, если нативный плагин недоступен.
- В CI через `ffmpeg` конвертируй короткие SFX `.mp3` в моно `.wav` (`48000 Hz`, `pcm_s16le`) со срезом начальной тишины (`silenceremove`), фоновую музыку копируй в `dist/audio/` как `.mp3`, а дубли `dist/assets/*.mp3` удаляй.

## 3. Иконка и заставка (`android-native/`)

- Подготовь оптимизированный `android-native/icon.png` (`512×512`) без метаданных (`-strip`, `-define png:compression-level=9`). Отдельный `splash.png` не нужен — заставка генерируется напрямую из `icon.png`. Используй **настоящие графические элементы из игры**, а не сгенерированные заглушки.
- Внешний фон `icon.png` делай сплошным цветом бренда (например, `#01154f`), а не большим радиальным градиентом — это держит вес иконки и `splash_icon.png` минимальным и убирает швы на адаптивной иконке и заставке.
- В CI генерируй mipmap-иконки (`mdpi`..`xxxhdpi`, foreground для адаптивной иконки с внутренним масштабом ~68% и заливкой цветом бренда) и `values/ic_launcher_background.xml`.
- **Не используй** полноэкранный растровый `splash.png` напрямую в `android:background="@drawable/splash"` — Android растянет его по пропорциям экрана (`fitXY`), и на вытянутых смартфонах (19.5:9, 20:9) логотип исказится по вертикали.
- Удали все шаблонные `splash.png` (`rm -f "${RES_DIR}"/drawable/splash.png "${RES_DIR}"/drawable-port-*/splash.png "${RES_DIR}"/drawable-land-*/splash.png`), сгенерируй один квадратный `res/drawable/splash_icon.png` (`432×432`, иконка `288×288` по центру на фоне бренда — безопасная зона Android 12+), опиши `res/drawable/splash.xml` как `<layer-list>` (фон `@color/ic_launcher_background` + квадратный элемент `240dp×240dp` с `android:gravity="center"`) и пропиши в `res/values/styles.xml` для `AppTheme.NoActionBarLaunch` `windowSplashScreenBackground`, `windowSplashScreenAnimatedIcon`, `postSplashScreenTheme` и `android:background="@drawable/splash"`. Это полностью убирает растягивание на любых экранах и экономит до 10 МБ в APK.

## 4. GitHub Actions (`.github/workflows/android-apk.yml`)

- Триггеры: `workflow_dispatch` и `push` в `main`/`master`.
- Окружение: `ubuntu-latest`, Node.js 24, Java 21 (`temurin`).
- Android SDK: найди или установи `cmdline-tools` + `sdkmanager`, прими лицензии, выбери установленный или доступный API (`android-37` / `android-37.0` с симлинком на `android-37` / fallback `android-36`). Если выбран не 37 — обнови `compileSdkVersion` и `targetSdkVersion` в `android/variables.gradle`.
- Порядок шагов:
  1. `npm install --no-audit --no-fund`
  2. юнит-тесты
  3. `npm run build`
  4. подготовка аудио через `ffmpeg` (WAV SFX + `main_music.mp3`, удаление `dist/assets/*.mp3`)
  5. `npx cap add android`
  6. копирование `SoundPoolPlugin.java` и генерация `MainActivity.java` (с `registerPlugin` и `EdgeToEdge.enable(this)`)
  7. генерация mipmap-иконок, `ic_launcher_background.xml`, одного `drawable/splash_icon.png`, `drawable/splash.xml` (`<layer-list>`) и `values/styles.xml`
  8. `npx cap sync android`
  9. `./gradlew assembleDebug --no-daemon`
  10. `actions/upload-artifact` для `android/app/build/outputs/apk/debug/app-debug.apk`

## 5. Проверка перед сборкой

- Убедись, что веб-версия собирается без ошибок (`npm run build`), линтер и тесты проходят.
- Проверь, что все пути к файлам в `src/assets/` и `android-native/` актуальны, а в `dist/` и `res/` нет лишних дублей аудио и сплеш-экранов.
- Проверь размер `android-native/icon.png` (желательно до 250–300 КБ) и убедись, что в `res/` не осталось растровых `splash.png`.
