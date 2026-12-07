<?php
declare(strict_types=1);
require __DIR__.'/../app/state.php';
function check(bool $ok): void {if (!$ok) throw new RuntimeException('check failed');}
$dir=sys_get_temp_dir().'/pd-state-test-'.bin2hex(random_bytes(6));
mkdir($dir,0700);
try {
 $a=connect($dir); $b=connect($dir);
 check(getState($a)['threshold']===5);
 saveState($a,(object)['terms'=>'nginx: 4','feedTerms'=>(object)['ubuntu'=>'PHP: 3']]);
 saveState($b,(object)['read'=>(object)['add'=>['https://example.test/a']]]);
 $shared=getState($a);
 check($shared['terms']==='nginx: 4' && $shared['feedTerms']->ubuntu==='PHP: 3');
 check($shared['read']===['https://example.test/a']);
 try {
  saveState($a,(object)['feeds'=>[(object)['id'=>'ubuntu','name'=>'x','url'=>'https://example.test/false']]]);
  throw new RuntimeException('bad source was accepted');
 } catch (InvalidArgumentException) {}
 check(getState($b)['terms']==='nginx: 4');
 saveState($a,(object)['feeds'=>array_map(fn($f)=>(object)$f,array_slice(array_values(FEEDS),1))]);
 check(!isset(getState($b)['feedTerms']->ubuntu));
 echo "SQLite persistence, independent updates, validation and rollback passed.\n";
} finally {
 unset($a,$b);
 foreach (glob($dir.'/*') as $file) unlink($file);
 rmdir($dir);
}
