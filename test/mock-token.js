({
  seed(to, amount) { storage.set('b:' + to, String(BigInt(storage.get('b:' + to) || '0') + BigInt(amount))); return true; },
  balanceOf(a) { return storage.get('b:' + String(a).toLowerCase()) || '0'; },
  transfer(to, amount) {
    const f = msg.sender; const a = BigInt(amount);
    const fb = BigInt(storage.get('b:' + f) || '0'); assert(fb >= a, 'insufficient balance');
    storage.set('b:' + f, (fb - a).toString());
    storage.set('b:' + to, (BigInt(storage.get('b:' + to) || '0') + a).toString());
    emit('Transfer', { from: f, to, value: a.toString() }); return true;
  },
})
