<?php
declare(strict_types=1);
require __DIR__.'/../app/state.php';
function reply(string $body,string $mime='text/plain',int $status=200): never {
 http_response_code($status);
 header('Content-Type: '.$mime.'; charset=utf-8');
 echo $body;
 exit;
}
function jsonResponse(mixed $body,int $status=200): never {reply(encode($body),'application/json',$status);}
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');
header('Referrer-Policy: no-referrer');
header("Content-Security-Policy: default-src 'none'; script-src 'self'; style-src 'self'; img-src https:; connect-src 'self' https:; form-action 'none'; base-uri 'none'; frame-ancestors 'none'");
$path=parse_url($_SERVER['REQUEST_URI']??'/',PHP_URL_PATH);
$method=$_SERVER['REQUEST_METHOD']??'GET';
if ($path==='/healthz' && $method==='GET') reply('ok');
$user=getenv('PATCHDECK_USER'); $password=getenv('PATCHDECK_PASSWORD');
if (!is_string($user)||$user===''||str_contains($user,':')||!is_string($password)||strlen($password)<16) {
 reply('Bitte PATCHDECK_USER und ein Passwort mit mindestens 16 Zeichen konfigurieren.','text/plain',503);
}
$userOk=hash_equals($user,$_SERVER['PHP_AUTH_USER']??'');
$passwordOk=hash_equals($password,$_SERVER['PHP_AUTH_PW']??'');
if (!$userOk||!$passwordOk) {
 header('WWW-Authenticate: Basic realm="TechDeck", charset="UTF-8"');
 reply('Anmeldung erforderlich.','text/plain',401);
}
if ($path==='/api/state') {
 try {
  $dir=getenv('PATCHDECK_DATA_DIR')?:'/var/lib/patchdeck';
  if ($method==='GET') jsonResponse(getState(connect($dir)));
  if ($method!=='PATCH') {header('Allow: GET, PATCH');reply('Methode nicht erlaubt.','text/plain',405);}
  if (strtolower(trim(explode(';',$_SERVER['CONTENT_TYPE']??'')[0]))!=='application/json') jsonResponse(['error'=>'JSON erwartet.'],415);
  $limit=450000;
  $buffer=file_get_contents('php://input',false,null,0,$limit+1);
  if ($buffer===false||strlen($buffer)>$limit) jsonResponse(['error'=>'Anfrage zu groß.'],413);
  $patch=json_decode($buffer,false,32,JSON_THROW_ON_ERROR);
  if (!$patch instanceof stdClass) bad();
  jsonResponse(saveState(connect($dir),$patch));
 } catch (InvalidArgumentException|JsonException) {
  jsonResponse(['error'=>'Ungültige Einstellungen.'],422);
 } catch (Throwable $error) {
  error_log('TechDeck: '.get_class($error).' in API');
  jsonResponse(['error'=>'Speicher gerade nicht verfügbar.'],503);
 }
}
if ($method!=='GET') {header('Allow: GET');reply('Methode nicht erlaubt.','text/plain',405);}
$assets=['/'=>['index.html','text/html'],'/style.css'=>['style.css','text/css'],'/app.js'=>['app.js','text/javascript'],'/rank.js'=>['rank.js','text/javascript'],'/shared-state.js'=>['shared-state.js','text/javascript']];
if (is_string($path)&&isset($assets[$path])) {
 [$file,$mime]=$assets[$path]; reply(file_get_contents(__DIR__.'/'.$file),$mime);
}
if (is_string($path)&&str_starts_with($path,'/feed/')) {
 $id=substr($path,6);
 if (!isset(FEEDS[$id])) reply('Feed nicht gefunden.','text/plain',404);
 $curl=curl_init(FEEDS[$id]['url']);
 $feed='';
 curl_setopt_array($curl,[
  CURLOPT_FOLLOWLOCATION=>false,CURLOPT_CONNECTTIMEOUT=>4,CURLOPT_TIMEOUT=>8,
  CURLOPT_USERAGENT=>'TechDeck/1.0',CURLOPT_HTTPHEADER=>['Accept: application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9'],
  CURLOPT_WRITEFUNCTION=>static function($curl,string $chunk) use (&$feed): int {
   if (strlen($feed)+strlen($chunk)>2500000) return 0;
   $feed.=$chunk;
   return strlen($chunk);
  },
 ]);
 if (defined('CURLOPT_PROTOCOLS_STR')) curl_setopt($curl,CURLOPT_PROTOCOLS_STR,'https');
 else curl_setopt($curl,CURLOPT_PROTOCOLS,CURLPROTO_HTTPS);
 $ok=curl_exec($curl);
 $mime=(string)curl_getinfo($curl,CURLINFO_CONTENT_TYPE);
 $code=curl_getinfo($curl,CURLINFO_RESPONSE_CODE);
 if (!$ok||$code!==200||!preg_match('/xml|rdf/i',$mime)) reply('Feed nicht abrufbar.','text/plain',502);
 reply($feed);
}
reply('Nicht gefunden.','text/plain',404);
