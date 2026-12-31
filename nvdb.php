<?php
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Vägar ur NVDB genom Trafikverkets öppna API (0.17.12). Webbläsaren skickar en ruta; servern lägger till
 * API-nyckeln, frågar Trafikverket och sparar svaret, så att nyckeln aldrig lämnar servern och samma plats inte
 * hämtas om och om igen. Inga personuppgifter: NVDB är öppna data (CC0).
 *
 *   GET nvdb.php?bbox=E0,N0,E1,N1   tabellerna i rutan (SWEREF 99 TM, meter), högst MAX_YTA
 *   GET nvdb.php                    läget: { ok, uppsatt }
 *
 * Inställningarna står i nvdb-config.php, i mappen ovanför appen eller i appens mapp (skickas aldrig med
 * publiceringen och tas aldrig bort av den):
 *
 *   <?php
 *   return ['nyckel' => 'nyckeln från data.trafikverket.se'];
 *
 * Frivilligt: 'mapp' => en skrivbar mapp för de sparade svaren. Utan den används systemets tillfälliga mapp. Lägg
 * den inte i /srv/apps/data, som säkerhetskopieras varje natt: svaren går alltid att hämta igen.
 */
const ADRESS = 'https://api.trafikinfo.trafikverket.se/v2/data.json';
const FORMAT = 1;                 // höj när svarets form ändras, så att gamla sparade svar inte används
const MAX_YTA = 12000000;         // m²; ett utsnitt är högst 4 km², men rutan i TM är större om det är vridet
const MAX_SIDA = 12000;           // m
const RUTNAT = 250;               // rutan vidgas till jämna 250 m, så att närliggande utsnitt delar svar
const DAGAR = 30;                 // så länge används ett sparat svar utan ny fråga
const DAGAR_RESERV = 90;          // så länge används det om Trafikverket inte svarar; sedan raderas det
const MAX_NYA_PER_DYGN = 3000;    // nya rutor per dygn för hela sajten, skydd för nyckeln
const SIDA = 10000;               // poster per fråga
const MAX_SVAR = 40000000;        // byte

// Tabellerna och fälten som följer med, med namnen utan å, ä, ö och i gemener. geo: linjerna behövs bara ur nätet.
// valfri: vägarna går att rita utan tabellen.
const TABELLER = [
  'natet'   => ['Vägtrafiknät', 'Vägdata.NVDB_DK_O', '1.2', ['nattyp'], 'geo' => true, 'valfri' => false],
  'bredd'   => ['Vägbredd', 'Vägdata.NVDB_DK_O', '1.2', ['bredd'], 'valfri' => true],
  'namn'    => ['Gatunamn', 'Vägdata.NVDB_DK_O', '1.2', ['namn'], 'valfri' => true],
  'ovrigt'  => ['ÖvrigtVägnamn', 'Vägdata.NVDB_DK_O', '1.2', ['namn'], 'valfri' => true],
  'gcm'     => ['GCMVägtyp', 'Vägdata.NVDB_DK_O', '1.2', ['gcm_typ'], 'valfri' => true],
  'slag'    => ['Vägslag', 'Vägdata.AGGREGAT_O', '1.2', ['typ', 'gagata', 'gangfartsomrade', 'avfartsvag_pafartsvag'], 'valfri' => true],
  'klass'   => ['FunktionellVägklass', 'Vägdata.NVDB_DK_O', '1.2', ['klass'], 'valfri' => true],
];

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function svara(int $kod, array $kropp): void {
  http_response_code($kod);
  header('Cache-Control: no-store');
  echo json_encode($kropp, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}
function skicka(string $json): void {
  header('Cache-Control: public, max-age=86400');
  echo $json;
  exit;
}
function lasKonfig(): ?array {
  foreach ([dirname(__DIR__) . '/nvdb-config.php', __DIR__ . '/nvdb-config.php'] as $f) {
    if (@is_file($f)) { $k = @include $f; return is_array($k) && !empty($k['nyckel']) ? $k : null; }
  }
  return null;
}
/** Fältnamnet utan å, ä, ö och i gemener: API:t skriver Nättyp, leveranserna Nattyp. */
function norm(string $s): string {
  return strtolower(strtr($s, ['å' => 'a', 'ä' => 'a', 'ö' => 'o', 'Å' => 'a', 'Ä' => 'a', 'Ö' => 'o']));
}
function xml(string $s): string { return htmlspecialchars($s, ENT_QUOTES | ENT_XML1, 'UTF-8'); }

/** En sida ur en tabell. Returnerar posterna, eller kastar med Trafikverkets felmeddelande. */
function fraga(array $k, array $tabell, array $b, int $hoppa): array {
  [$objekt, $rymd, $version] = $tabell;
  $kropp = '<REQUEST><LOGIN authenticationkey="' . xml((string) $k['nyckel']) . '"/>'
    . '<QUERY objecttype="' . xml($objekt) . '" namespace="' . xml($rymd) . '" schemaversion="' . $version . '" limit="' . SIDA . '"'
    . ($hoppa ? ' skip="' . $hoppa . '"' : '') . '><FILTER>'
    . '<INTERSECTS name="Geometry.WKT-SWEREF99TM-3D" shape="box" value="' . "$b[0] $b[1], $b[2] $b[3]" . '"/></FILTER></QUERY></REQUEST>';
  $ctx = stream_context_create(['http' => ['method' => 'POST', 'timeout' => 25, 'ignore_errors' => true, 'follow_location' => 0,
    'header' => "Content-Type: text/xml; charset=utf-8\r\nAccept: application/json\r\nUser-Agent: Hojdkurvor/1.0 (+https://hojdkurvor.se/)\r\n", 'content' => $kropp]]);
  $adress = $k['adress'] ?? ADRESS;   // 'adress' i inställningarna är bara för testerna
  $svar = @file_get_contents($adress, false, $ctx, 0, MAX_SVAR);
  if ($svar === false) throw new RuntimeException('Trafikverket svarade inte.');
  $d = json_decode($svar, true);
  $r = $d['RESPONSE']['RESULT'][0] ?? null;
  if (!is_array($r)) throw new RuntimeException('Oväntat svar från Trafikverket.');
  if (isset($r['ERROR'])) throw new RuntimeException('Trafikverket: ' . substr((string) ($r['ERROR']['MESSAGE'] ?? 'okänt fel'), 0, 300));
  return is_array($r[$objekt] ?? null) ? $r[$objekt] : [];
}

/** Hela tabellen i rutan, med bara de fält som appen använder: [[element, från, till, värden…, linje?], …]. */
function tabell(array $k, array $t, array $b): array {
  $ut = []; $falt = [];
  for ($hoppa = 0; ; $hoppa += SIDA) {
    $poster = fraga($k, $t, $b, $hoppa);
    foreach ($poster as $p) {
      if (!is_array($p) || !empty($p['Deleted'])) continue;
      $n = [];
      foreach ($p as $namn => $v) $n[norm((string) $namn)] = $v;
      if (!$falt) $falt = array_keys($p);
      $rad = [(string) ($n['element_id'] ?? ''), (float) ($n['start_measure'] ?? 0), (float) ($n['end_measure'] ?? 1)];
      foreach ($t[3] as $f) $rad[] = $n[$f] ?? null;
      if (!empty($t['geo'])) {
        $wkt = null;
        foreach ((array) ($n['geometry'] ?? []) as $gn => $g) if (is_string($g) && stripos((string) $gn, 'SWEREF99TM') !== false) { $wkt = $g; break; }
        if ($wkt === null) continue;
        // bara x och y, på centimetern: höjden används inte
        $rad[] = preg_replace_callback('/(-?[\d.]+) (-?[\d.]+)(?: -?[\d.]+){0,2}/', fn($m) => round((float) $m[1], 2) . ' ' . round((float) $m[2], 2), $wkt);
      }
      $ut[] = $rad;
    }
    if (count($poster) < SIDA || $hoppa >= 4 * SIDA) break;
  }
  return ['rader' => $ut, 'falt' => $falt];
}

// ------------------------------------------------------------------
if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') svara(405, ['ok' => false, 'fel' => 'Bara GET.']);
$k = lasKonfig();
if (!isset($_GET['bbox'])) svara(200, ['ok' => true, 'uppsatt' => $k !== null, 'format' => FORMAT]);
if ($k === null) svara(503, ['ok' => false, 'uppsatt' => false, 'fel' => 'NVDB är inte uppsatt på servern.']);

// Bara för Höjdkurvor i en webbläsare: nyckeln har en gräns som andra sajter inte ska förbruka.
$vard = strtolower((string) ($_SERVER['HTTP_HOST'] ?? ''));
$fran = (string) ($_SERVER['HTTP_ORIGIN'] ?? $_SERVER['HTTP_REFERER'] ?? '');
$plats = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? null;
$franVard = strtolower((string) parse_url($fran, PHP_URL_HOST)) . (parse_url($fran, PHP_URL_PORT) ? ':' . parse_url($fran, PHP_URL_PORT) : '');
if (($plats !== null && $plats !== 'same-origin') || ($plats === null && ($fran === '' || $franVard !== $vard))) svara(403, ['ok' => false, 'fel' => 'Bara för Höjdkurvor.']);

$b = array_map('trim', explode(',', (string) $_GET['bbox']));
if (count($b) !== 4 || count(array_filter($b, fn($v) => preg_match('/^\d{6,7}(\.\d+)?$/', $v))) !== 4) svara(400, ['ok' => false, 'fel' => 'Ogiltig ruta.']);
$b = [(int) (floor($b[0] / RUTNAT) * RUTNAT), (int) (floor($b[1] / RUTNAT) * RUTNAT), (int) (ceil($b[2] / RUTNAT) * RUTNAT), (int) (ceil($b[3] / RUTNAT) * RUTNAT)];
$w = $b[2] - $b[0]; $h = $b[3] - $b[1];
if ($w <= 0 || $h <= 0 || $b[0] < 200000 || $b[2] > 1000000 || $b[1] < 6100000 || $b[3] > 7700000) svara(400, ['ok' => false, 'fel' => 'Rutan ligger inte i Sverige.']);
if ($w * $h > MAX_YTA || max($w, $h) > MAX_SIDA) svara(413, ['ok' => false, 'fel' => 'Rutan är för stor.']);

$mapp = rtrim((string) ($k['mapp'] ?? (sys_get_temp_dir() . '/hojdkurvor-nvdb')), '/');
if (!is_dir($mapp)) @mkdir($mapp, 0700, true);
$sparar = is_dir($mapp) && is_writable($mapp);
$fil = $mapp . '/v' . FORMAT . '_' . implode('_', $b) . '.json';
$alder = $sparar && is_file($fil) ? time() - filemtime($fil) : null;
if ($alder !== null && $alder < DAGAR * 86400) skicka((string) file_get_contents($fil));

try {
  if ($sparar) {
    // städa och räkna: gamla svar bort, och ett tak för nya frågor per dygn
    $nya = 0;
    foreach (glob($mapp . '/v*.json') ?: [] as $f) {
      $a = time() - (int) @filemtime($f);
      if ($a > DAGAR_RESERV * 86400) @unlink($f); elseif ($a < 86400) $nya++;
    }
    if ($nya >= MAX_NYA_PER_DYGN) throw new RuntimeException('Gränsen för nya platser i dag är nådd.');
  }
  $ut = ['ok' => true, 'format' => FORMAT, 'hamtad' => date('Y-m-d'), 'ruta' => $b, 'tabeller' => [], 'falt' => [], 'saknas' => []];
  $slut = microtime(true) + 45;
  foreach (TABELLER as $id => $t) {
    try {
      if ($t['valfri'] && microtime(true) > $slut) throw new RuntimeException('Tiden räckte inte.');
      $r = tabell($k, $t, $b);
      $ut['tabeller'][$id] = $r['rader']; $ut['falt'][$id] = $r['falt'];
    } catch (RuntimeException $e) {
      if (!$t['valfri']) throw $e;
      $ut['saknas'][$id] = $e->getMessage();
    }
  }
} catch (RuntimeException $e) {
  if ($alder !== null) skicka((string) file_get_contents($fil));   // hellre ett äldre svar än inget
  error_log('nvdb.php: ' . $e->getMessage());
  svara(502, ['ok' => false, 'fel' => $e->getMessage()]);
}
$json = json_encode($ut, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
if ($json === false) svara(502, ['ok' => false, 'fel' => 'Svaret gick inte att läsa.']);
// ett svar där en tabell saknas sparas inte: nästa försök kan ge allt
if ($sparar && !$ut['saknas']) { $tmp = $fil . '.' . bin2hex(random_bytes(4)); if (@file_put_contents($tmp, $json) !== false) @rename($tmp, $fil); }
if ($ut['saknas']) {
  http_response_code(203);   // ett ofullständigt svar: 200 hade sparats i webbläsaren i 30 dagar (js/hamtminne.js)
  header('Cache-Control: no-store'); echo $json; exit;
}
skicka($json);
