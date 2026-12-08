<?php
require __DIR__ . '/lib.php';
security_headers();
header('Cache-Control: no-store');
$boot = bootstrap();
$asset = fn(string $file) => $file . '?v=' . filemtime(__DIR__ . '/' . $file);
?>
<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta name="description" content="Powerlift Philippines: find powerlifting meets, register online and view official results.">
  <meta property="og:title" content="Powerlift Philippines">
  <meta property="og:description" content="Find powerlifting meets, register online and view official results.">
  <meta property="og:type" content="website">
  <title>Powerlift Philippines</title>
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='6' fill='%23c8202f'/%3E%3Ctext x='16' y='22' font-family='Arial' font-size='15' font-weight='bold' text-anchor='middle' fill='white'%3EPL%3C/text%3E%3C/svg%3E">
  <link rel="stylesheet" href="<?= $asset('assets/app.css') ?>">
  <script type="application/json" id="boot"><?= json_encode($boot, JSON_UNESCAPED_UNICODE | JSON_HEX_TAG | JSON_HEX_AMP) ?></script>
  <script src="<?= $asset('assets/js/core.js') ?>" defer></script>
  <script src="<?= $asset('assets/js/public.js') ?>" defer></script>
  <script src="<?= $asset('assets/js/admin.js') ?>" defer></script>
  <script src="<?= $asset('assets/js/qr.js') ?>" defer></script>
  <script src="<?= $asset('assets/js/features.js') ?>" defer></script>
</head>
<body>
  <noscript>
    <h1>Powerlift Philippines</h1>
    <p>This website needs JavaScript. Upcoming meets:</p>
    <ul>
      <?php foreach ($boot['events'] as $e): if (is_past($e['date'])) continue; ?>
        <li><?= htmlspecialchars($e['name'] . ' - ' . $e['date'] . ' - ' . $e['place']) ?></li>
      <?php endforeach; ?>
    </ul>
  </noscript>
</body>
</html>
