<?php
// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Agrell Arkitektur AB
/*
 * Biblioteket med användarskapade omgivningsbyggnader (Höjdkurvor 0.17.7, etapp 3 av den användarskapade
 * omgivningen). Läsa får alla; lägga in, ändra status och dölja får bara den som har bibliotekets nyckel
 * (ägaren, tills det öppna inskicket med villkor kommer i etapp 4).
 *
 *   GET  bibliotek.php?bbox=E1,N1,E2,N2      modellerna i rutan (SWEREF 99 TM), senaste publicerade versionen
 *   GET  bibliotek.php?id=ID                  en modell med alla versioner
 *   GET  bibliotek.php                        läget: om biblioteket är uppsatt och hur många modeller det har
 *   POST bibliotek.php                        ny modell eller ny version (JSON, rubriken X-Bibliotek-Nyckel)
 *   POST bibliotek.php?atgard=status          { id, status: publicerad | dold | borttagen } (nyckeln)
 *
 * Biblioteket sparar ingenting ur Lantmäteriets byggnadsskikt, inte heller objektidentiteten (beslut
 * 27 november 2026) och sedan 0.17.10 inte heller en kontrollsumma av husets fotavtryck (ägarens besked
 * 21 december; gamla summor rensas bort). En modell har bara sitt eget fotavtryck för matchningen på överlapp.
 *
 * Inställningarna står i bibliotek-config.php, i mappen ovanför appen eller i appens mapp (skickas aldrig
 * med publiceringen och tas aldrig bort av den):
 *
 *   <?php
 *   return [
 *     'nyckel' => 'en lång slumpad nyckel',          // för att lägga in modeller
 *     'mapp'   => '/srv/apps/data/hojdkurvor',       // skrivbar mapp utanför appen, där databasen ligger
 *   ];
 *
 * Databasen är SQLite (bibliotek.sqlite) när PHP har pdo_sqlite, annars en JSON-fil (bibliotek.json) med lås.
 * Utan inställningar svarar läsningen med en tom lista, så att appen använder standardhusen.
 */

const MAX_KROPPAR = 200;
const MAX_STORLEK = 1500000;      // byte JSON per modell
const MAX_SVAR = 300;             // modeller per svar
const LICENS = 'CC BY 4.0';
const VILLKOR = 'agare-2026-12';  // villkorsversionen för det som ägaren lägger in

header('Content-Type: application/json; charset=utf-8');
header('X-Content-Type-Options: nosniff');

function svara(int $kod, array $kropp, int $cache = 0): void {
  http_response_code($kod);
  header('Cache-Control: ' . ($cache > 0 ? "public, max-age=$cache" : 'no-store'));
  echo json_encode($kropp, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
  exit;
}

/** De första n tecknen (UTF-8), också utan mbstring. */
function kort(string $s, int $fran, int $n): string {
  if (function_exists('mb_substr')) return mb_substr($s, $fran, $n);
  preg_match_all('/./us', $s, $m);
  return implode('', array_slice($m[0], $fran, $n));
}

function lasKonfig(): ?array {
  foreach ([dirname(__DIR__) . '/bibliotek-config.php', __DIR__ . '/bibliotek-config.php'] as $f) {
    if (@is_file($f)) { $k = @include $f; return is_array($k) ? $k : null; }
  }
  return null;
}

/** Lagringen: SQLite om det finns, annars en JSON-fil. */
final class Lager {
  private $db = null;   // PDO, eller null med JSON-filen
  private string $fil;
  public function __construct(string $mapp) {
    if (!is_dir($mapp)) @mkdir($mapp, 0770, true);
    if (!is_dir($mapp) || !is_writable($mapp)) throw new RuntimeException('Bibliotekets mapp finns inte eller går inte att skriva i.');
    if (class_exists('PDO') && in_array('sqlite', PDO::getAvailableDrivers(), true)) {
      $this->db = new PDO('sqlite:' . $mapp . '/bibliotek.sqlite', null, null, [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
      $this->db->exec('PRAGMA busy_timeout = 4000');
      $this->db->exec('CREATE TABLE IF NOT EXISTS modell (id TEXT NOT NULL, version INTEGER NOT NULL, status TEXT NOT NULL,
        emin REAL, nmin REAL, emax REAL, nmax REAL, datum TEXT, data TEXT NOT NULL, PRIMARY KEY (id, version))');
      $this->db->exec('CREATE INDEX IF NOT EXISTS modell_ruta ON modell (emin, emax, nmin, nmax)');
    } else {
      $this->fil = $mapp . '/bibliotek.json';
    }
    $this->rensaKontrollsummor();
  }
  /**
   * 0.17.10 (ägarens besked 21 december): kontrollsummorna av husens fotavtryck tas bort ur alla sparade
   * modeller, så att inget som härrör ur Lantmäteriets Byggnad finns hos One.com. Gör inget när de redan är borta.
   */
  private function rensaKontrollsummor(): void {
    if ($this->db) {
      $rader = $this->db->query("SELECT id, version, data FROM modell WHERE data LIKE '%\"hashar\"%'")->fetchAll(PDO::FETCH_ASSOC);
      if (!$rader) return;
      $q = $this->db->prepare('UPDATE modell SET data = ? WHERE id = ? AND version = ?');
      foreach ($rader as $r) {
        $m = json_decode($r['data'], true);
        if (!is_array($m)) continue;
        unset($m['hashar']);
        $q->execute([json_encode($m, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES), $r['id'], $r['version']]);
      }
      $this->db->exec('VACUUM');
      return;
    }
    if (!is_file($this->fil) || strpos((string)file_get_contents($this->fil), '"hashar"') === false) return;
    $this->medLas(function (&$rader) { foreach ($rader as &$r) if (is_array($r['data'] ?? null)) unset($r['data']['hashar']); });
  }
  public function typ(): string { return $this->db ? 'sqlite' : 'json'; }
  /** Alla rader [id, version, status, ruta[4], datum, data] (JSON-filen). */
  private function lasJson(): array {
    if (!is_file($this->fil)) return [];
    $d = json_decode((string)file_get_contents($this->fil), true);
    return is_array($d) ? $d : [];
  }
  private function medLas(callable $fn) {
    $h = fopen($this->fil . '.las', 'c');
    flock($h, LOCK_EX);
    try {
      $rader = $this->lasJson();
      $ut = $fn($rader);
      file_put_contents($this->fil . '.tmp', json_encode($rader, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
      rename($this->fil . '.tmp', $this->fil);
      return $ut;
    } finally { flock($h, LOCK_UN); fclose($h); }
  }
  public function iRuta(array $b): array {
    if ($this->db) {
      $q = $this->db->prepare("SELECT id, version, status, data FROM modell WHERE emax >= ? AND emin <= ? AND nmax >= ? AND nmin <= ? ORDER BY id, version");
      $q->execute([$b[0], $b[2], $b[1], $b[3]]);
      $rader = $q->fetchAll(PDO::FETCH_ASSOC);
    } else {
      $rader = array_values(array_filter($this->lasJson(), fn($r) => $r['ruta'][2] >= $b[0] && $r['ruta'][0] <= $b[2] && $r['ruta'][3] >= $b[1] && $r['ruta'][1] <= $b[3]));
    }
    // senaste versionen per modell, bara publicerade
    $senast = [];
    foreach ($rader as $r) { if (!isset($senast[$r['id']]) || $r['version'] > $senast[$r['id']]['version']) $senast[$r['id']] = $r; }
    $ut = [];
    foreach ($senast as $r) {
      if ($r['status'] !== 'publicerad') continue;
      $m = is_array($r['data']) ? $r['data'] : json_decode($r['data'], true);
      if (is_array($m)) { unset($m['hashar']); $ut[] = $m; }
      if (count($ut) >= MAX_SVAR) break;
    }
    return $ut;
  }
  public function versioner(string $id): array {
    if ($this->db) {
      $q = $this->db->prepare('SELECT status, data FROM modell WHERE id = ? ORDER BY version');
      $q->execute([$id]);
      $rader = $q->fetchAll(PDO::FETCH_ASSOC);
    } else $rader = array_values(array_filter($this->lasJson(), fn($r) => $r['id'] === $id));
    return array_map(function ($r) { $m = is_array($r['data']) ? $r['data'] : json_decode($r['data'], true); $m['status'] = $r['status']; return $m; }, $rader);
  }
  public function senasteVersion(string $id): int {
    if ($this->db) { $q = $this->db->prepare('SELECT MAX(version) FROM modell WHERE id = ?'); $q->execute([$id]); return (int)$q->fetchColumn(); }
    $v = 0; foreach ($this->lasJson() as $r) if ($r['id'] === $id) $v = max($v, (int)$r['version']);
    return $v;
  }
  public function laggIn(array $m): void {
    $rad = ['id' => $m['id'], 'version' => $m['version'], 'status' => 'publicerad', 'ruta' => $m['ruta'], 'datum' => $m['datum'], 'data' => $m];
    if ($this->db) {
      $q = $this->db->prepare('INSERT INTO modell (id, version, status, emin, nmin, emax, nmax, datum, data) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
      $q->execute([$m['id'], $m['version'], 'publicerad', $m['ruta'][0], $m['ruta'][1], $m['ruta'][2], $m['ruta'][3], $m['datum'], json_encode($m, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES)]);
      return;
    }
    $this->medLas(function (&$rader) use ($rad) { $rader[] = $rad; });
  }
  public function satStatus(string $id, string $status): int {
    if ($this->db) { $q = $this->db->prepare('UPDATE modell SET status = ? WHERE id = ?'); $q->execute([$status, $id]); return $q->rowCount(); }
    return $this->medLas(function (&$rader) use ($id, $status) { $n = 0; foreach ($rader as &$r) if ($r['id'] === $id) { $r['status'] = $status; $n++; } return $n; });
  }
  public function antal(): int {
    if ($this->db) return (int)$this->db->query("SELECT COUNT(DISTINCT id) FROM modell WHERE status = 'publicerad'")->fetchColumn();
    return count(array_unique(array_map(fn($r) => $r['id'], array_filter($this->lasJson(), fn($r) => $r['status'] === 'publicerad'))));
  }
}

$k = lasKonfig();
$metod = $_SERVER['REQUEST_METHOD'] ?? 'GET';
if ($metod === 'OPTIONS') svara(204, []);

try {
  $lager = $k && !empty($k['mapp']) ? new Lager((string)$k['mapp']) : null;
} catch (Throwable $e) {
  $lager = null;
  $lagerFel = $e->getMessage();
}

if ($metod === 'GET') {
  if (isset($_GET['bbox'])) {
    $b = array_map('floatval', explode(',', (string)$_GET['bbox']));
    if (count($b) !== 4 || $b[2] < $b[0] || $b[3] < $b[1] || $b[2] - $b[0] > 20000 || $b[3] - $b[1] > 20000) svara(400, ['ok' => false, 'fel' => 'Rutan ska vara E1,N1,E2,N2 i SWEREF 99 TM, högst 20 km.']);
    if (!$lager) svara(200, ['ok' => true, 'uppsatt' => false, 'modeller' => []]);
    svara(200, ['ok' => true, 'uppsatt' => true, 'licens' => LICENS, 'modeller' => $lager->iRuta($b)], 60);
  }
  if (isset($_GET['id'])) {
    if (!$lager) svara(404, ['ok' => false, 'fel' => 'Biblioteket är inte uppsatt.']);
    $id = preg_replace('/[^a-z0-9-]/', '', strtolower((string)$_GET['id']));
    $v = $lager->versioner($id);
    if (!$v) svara(404, ['ok' => false, 'fel' => 'Modellen finns inte.']);
    svara(200, ['ok' => true, 'versioner' => $v]);
  }
  svara(200, ['ok' => true, 'uppsatt' => (bool)$lager, 'lagring' => $lager ? $lager->typ() : null, 'antal' => $lager ? $lager->antal() : 0,
    'fel' => $lager ? null : ($lagerFel ?? ($k ? 'bibliotek-config.php saknar mapp.' : 'Hittar inte bibliotek-config.php, varken i mappen ovanför appen eller i appens mapp.'))]);
}

if ($metod !== 'POST') svara(405, ['ok' => false, 'fel' => 'Metoden stöds inte.']);

// skriva: bara från appens egen sida och med nyckeln
function vardnamn(string $adress): string { $d = parse_url($adress); return is_array($d) && !empty($d['host']) ? strtolower($d['host']) . (isset($d['port']) ? ':' . $d['port'] : '') : ''; }
$plats = $_SERVER['HTTP_SEC_FETCH_SITE'] ?? '';
$kalla = (string)($_SERVER['HTTP_ORIGIN'] ?? ($_SERVER['HTTP_REFERER'] ?? ''));
$utanPort = fn($v) => preg_replace('/:(80|443)$/', '', $v);
if (($plats !== '' && $plats !== 'same-origin') || $utanPort(vardnamn($kalla)) !== $utanPort(strtolower((string)($_SERVER['HTTP_HOST'] ?? '')))) svara(403, ['ok' => false, 'fel' => 'Biblioteket tar bara emot från appens egen sida.']);
if (stripos((string)($_SERVER['CONTENT_TYPE'] ?? ''), 'application/json') !== 0) svara(415, ['ok' => false, 'fel' => 'Skicka JSON.']);
if (!$lager) svara(503, ['ok' => false, 'fel' => 'Biblioteket är inte uppsatt på servern: ' . ($lagerFel ?? 'bibliotek-config.php saknas eller saknar mapp.')]);
$nyckel = (string)($_SERVER['HTTP_X_BIBLIOTEK_NYCKEL'] ?? '');
if (empty($k['nyckel']) || !hash_equals((string)$k['nyckel'], $nyckel)) { usleep(400000); svara(403, ['ok' => false, 'fel' => 'Fel nyckel. Inskick för alla kommer senare; nu kan bara ägaren lägga in modeller.']); }

$ra = file_get_contents('php://input', false, null, 0, MAX_STORLEK + 1);
if (strlen((string)$ra) > MAX_STORLEK) svara(413, ['ok' => false, 'fel' => 'Modellen är för stor.']);
$d = json_decode($ra ?: '', true);
if (!is_array($d)) svara(400, ['ok' => false, 'fel' => 'Kunde inte läsa modellen.']);

if (($_GET['atgard'] ?? '') === 'status') {
  $id = preg_replace('/[^a-z0-9-]/', '', strtolower((string)($d['id'] ?? '')));
  $st = (string)($d['status'] ?? '');
  if (!in_array($st, ['publicerad', 'dold', 'borttagen'], true)) svara(400, ['ok' => false, 'fel' => 'Okänd status.']);
  $n = $lager->satStatus($id, $st);
  svara($n ? 200 : 404, ['ok' => (bool)$n, 'andrade' => $n]);
}

// rimlighet: läge i Sverige (SWEREF 99 TM), kroppar, kontrollsummor och fotavtryck
$tal = fn($x) => is_numeric($x) ? (float)$x : NAN;
$kroppar = $d['kroppar'] ?? null;
if (!is_array($kroppar) || !$kroppar || count($kroppar) > MAX_KROPPAR) svara(400, ['ok' => false, 'fel' => 'Modellen ska ha mellan 1 och ' . MAX_KROPPAR . ' kroppar.']);
$fot = $d['fot'] ?? null;
if (!is_array($fot) || count($fot) < 3 || count($fot) > 2000) svara(400, ['ok' => false, 'fel' => 'Modellen saknar fotavtryck.']);
$e = []; $n = [];
foreach ($fot as $p) {
  if (!is_array($p) || count($p) < 2 || !is_finite($tal($p[0])) || !is_finite($tal($p[1]))) svara(400, ['ok' => false, 'fel' => 'Fotavtrycket har en felaktig punkt.']);
  $e[] = (float)$p[0]; $n[] = (float)$p[1];
}
$ruta = [min($e), min($n), max($e), max($n)];
if ($ruta[0] < 180000 || $ruta[2] > 1100000 || $ruta[1] < 6100000 || $ruta[3] > 7700000) svara(400, ['ok' => false, 'fel' => 'Modellen ligger inte i Sverige (SWEREF 99 TM).']);
if ($ruta[2] - $ruta[0] > 1500 || $ruta[3] - $ruta[1] > 1500) svara(400, ['ok' => false, 'fel' => 'Modellen är större än 1,5 km.']);
$namn = trim(kort((string)($d['namn'] ?? ''), 0, 80));
if ($namn === '') svara(400, ['ok' => false, 'fel' => 'Ge byggnaden ett namn.']);

$id = preg_replace('/[^a-z0-9-]/', '', strtolower((string)($d['id'] ?? '')));
$version = 1;
if ($id !== '') {
  $forra = $lager->senasteVersion($id);
  if (!$forra) svara(404, ['ok' => false, 'fel' => 'Modellen som ska få en ny version finns inte.']);
  $version = $forra + 1;
} else $id = bin2hex(random_bytes(8));

$m = [
  'id' => $id, 'version' => $version, 'namn' => $namn,
  'av' => trim(kort((string)($d['av'] ?? ''), 0, 80)),
  'licens' => LICENS, 'villkor' => VILLKOR, 'datum' => gmdate('Y-m-d'),
  'app' => kort((string)($d['app'] ?? ''), 0, 20),
  'fot' => array_map(fn($p) => [round((float)$p[0], 2), round((float)$p[1], 2)], $fot),
  'ruta' => $ruta,
  'kroppar' => $kroppar,
];
$lager->laggIn($m);
svara(200, ['ok' => true, 'id' => $id, 'version' => $version]);
