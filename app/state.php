<?php
declare(strict_types=1);
const FEEDS = [
 'ubuntu'=>['id'=>'ubuntu','name'=>'Ubuntu Security','url'=>'https://ubuntu.com/security/notices/rss.xml','builtin'=>true],
 'debian'=>['id'=>'debian','name'=>'Debian LTS','url'=>'https://www.debian.org/lts/security/dla-long.rdf','builtin'=>true],
 'isc'=>['id'=>'isc','name'=>'SANS Internet Storm Center','url'=>'https://isc.sans.edu/rssfeed_full.xml','builtin'=>true],
];
function initialState(): array {
 return ['feeds'=>array_values(FEEDS),'terms'=>"Linux: 1\nUbuntu: 2\nDebian: 2\nOpenSSH: 3\nPHP: 2",'threshold'=>5,'feedTerms'=>(object)[],'read'=>[]];
}
function validId(mixed $v): bool {
 return is_string($v) && (isset(FEEDS[$v]) || preg_match('/\Afeed-[0-9a-f]{24}\z/D', $v) === 1);
}
function validUrl(mixed $v, bool $httpsOnly = false): bool {
 if (!is_string($v) || strlen($v)>3000 || filter_var($v, FILTER_VALIDATE_URL)===false) return false;
 $p=parse_url($v);
 return in_array($p['scheme']??'', $httpsOnly?['https']:['http','https'], true) && isset($p['host']) && !isset($p['user']) && !isset($p['pass']);
}
function encode(mixed $v): string {
 return json_encode($v, JSON_THROW_ON_ERROR | JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
}
function connect(string $dir): PDO {
 $db = new PDO('sqlite:'.$dir.'/patchdeck.sqlite3', null, null, [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
 $db->exec('PRAGMA busy_timeout=3500');
 $db->exec('CREATE TABLE IF NOT EXISTS state (id INTEGER PRIMARY KEY CHECK(id=1), body TEXT NOT NULL)');
 return $db;
}
function getState(PDO $db): array {
 $body=$db->query('SELECT body FROM state WHERE id=1')->fetchColumn();
 return $body===false ? initialState() : (array)json_decode($body, false, 32, JSON_THROW_ON_ERROR);
}
function bad(): never {throw new InvalidArgumentException('Ungültige Einstellungen.');}
function applyPatch(array $state, stdClass $patch): array {
 if (array_diff(array_keys((array)$patch),['feeds','terms','threshold','feedTerms','read'])!==[]) bad();
 if (property_exists($patch,'feeds')) {
  if (!is_array($patch->feeds) || count($patch->feeds)>12) bad();
  $feeds=[]; $urls=[];
  foreach ($patch->feeds as $f) {
   if (!$f instanceof stdClass || !validId($f->id??null) || isset($feeds[$f->id]) || !is_string($f->name??null) || trim($f->name)==='' || strlen($f->name)>160 || !validUrl($f->url??null, true) || isset($urls[$f->url])) bad();
   $builtin=isset(FEEDS[$f->id]);
   if ($builtin && $f->url!==FEEDS[$f->id]['url']) bad();
   $feeds[$f->id]=['id'=>$f->id,'name'=>trim($f->name),'url'=>$f->url,'builtin'=>$builtin];
   $urls[$f->url]=true;
  }
  $state['feeds']=array_values($feeds);
 }
 if (property_exists($patch,'terms')) {
  if (!is_string($patch->terms)||strlen($patch->terms)>25000) bad();
  $state['terms']=$patch->terms;
 }
 if (property_exists($patch,'threshold')) {
  if (!is_int($patch->threshold)||$patch->threshold<2||$patch->threshold>40) bad();
  $state['threshold']=$patch->threshold;
 }
 $ids=[];
 foreach ($state['feeds'] as $f) $ids[((array)$f)['id']]=true;
 $overrides=array_intersect_key((array)$state['feedTerms'],$ids);
 if (property_exists($patch,'feedTerms')) {
  if (!$patch->feedTerms instanceof stdClass || count((array)$patch->feedTerms)>24) bad();
  foreach ($patch->feedTerms as $id=>$terms) {
   if (!validId((string)$id) || ($terms!==null && (!is_string($terms)||strlen($terms)>25000))) bad();
   if ($terms===null || $terms==='') unset($overrides[$id]);
   elseif (isset($ids[$id])) $overrides[$id]=$terms;
  }
 }
 $state['feedTerms']=(object)$overrides;
 if (property_exists($patch,'read')) {
  if (!$patch->read instanceof stdClass) bad();
  $read=array_fill_keys($state['read'],true);
  foreach (['remove','add'] as $action) {
   $urls=$patch->read->{$action}??[];
   if (!is_array($urls)||count($urls)>1500) bad();
   foreach ($urls as $url) {
    if (!validUrl($url)) bad();
    if ($action==='remove') unset($read[$url]); else $read[$url]=true;
   }
  }
  $state['read']=array_slice(array_keys($read),-1500);
 }
 return $state;
}
function saveState(PDO $db, stdClass $patch): array {
 $db->exec('BEGIN IMMEDIATE');
 try {
  $state=applyPatch(getState($db),$patch);
  $q=$db->prepare('INSERT INTO state(id,body) VALUES(1,?) ON CONFLICT(id) DO UPDATE SET body=excluded.body');
  $q->execute([encode($state)]);
  $db->exec('COMMIT');
  return $state;
 } catch (Throwable $e) {
  $db->exec('ROLLBACK');
  throw $e;
 }
}
