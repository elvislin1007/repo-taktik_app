import re, math

def dmg(d, big=False):
    d = str(d).upper()
    if d == 'D6': return 4 if big else 3
    return {'D3': 2, 'D6+2': 5, 'D3+3': 5, 'D3+6': 8, '3D3': 6, 'D6+1': 4, '2D6': 7}.get(d, d if not d.isdigit() else int(d))

def ranged(name, rng, typ, s, ap, d, kw=''):
    ap = abs(ap)
    boom = any(k in kw for k in ('噴射', 'HE(', 'HEAT', 'AOE'))
    dv = dmg(d, s >= 9 and not boom)
    if s <= 3: add = 4 if boom else 3
    elif s <= 5: add = 4
    elif s <= 7: add = 5 if '仇敵' in name else 4 if dv == 1 or ap == 0 else 5
    else: add = 5
    st = s + ap + add
    t, n = re.match(r'(Heavy|Assault|Rapid Fire|Pistol|Grenade)\s*(.*)', typ).groups()
    n = n or '1'
    key = {'Heavy': '重型', 'Assault': '突擊', 'Rapid Fire': '速射', 'Pistol': '手槍', 'Grenade': ''}[t]
    if t == 'Rapid Fire': a = f'{n}/{2 * int(n)}'
    elif '噴射' in kw: a = n
    elif boom and not n.isdigit(): a = '1'
    else: a = str({'D3': 2, '2D3': 4, '3D3': 6, 'D6': 3}.get(n, n))
    r = f'{rng - 6}(6-{rng})' if '光學' in kw else str(rng)
    return dict(name=name, rules='、'.join(x for x in (key, kw) if x), RNG=r, STR=str(st), D=str(dv), AS=a, RL='？')

def melee(name, s, ap, d, minus1=False, base=4, kw=''):
    ds = {'x2': base, 'x3': base * 2, 'User': 0}.get(s, None)
    if ds is None: ds = int(s)
    st = ds + abs(ap) + 2 + (1 if '斧' in name else 0) + (2 if '閃電爪' in name else 0)
    return dict(name=name, rules='、'.join(x for x in (kw, '後攻(1)' if minus1 else '') if x), RNG='CC1', STR=f'+{st}', D=str(dmg(d)), AS='-1' if minus1 else '+0', RL='-')

def hh_ap(ap):
    return 0 if str(ap) in ('-', '', 'None') else max(0, 5 - int(ap))

def hh_dmg(s, brutal=0):
    return brutal or (1 if s <= 5 else 2 if s <= 7 else 3 if s == 8 else 4)

def hh_ranged(name, rng, typ, s, ap, kw='', d=None, twin=False):
    w = ranged(name, rng, typ, s, hh_ap(ap), d or hh_dmg(s), kw)
    if twin and w['AS'].isdigit(): w['AS'] = str(2 * int(w['AS']))
    return w

def hh_melee(name, s, ap, kw='', unwieldy=False, d=None):
    return melee(name, s, hh_ap(ap), d or 1, unwieldy, kw=kw)

def unit(M, WS, BS, S, T, W, Ld, Sv, Inv=None, I=None, mods=None):
    r = dict(M=M, STR=S + 2, FS=7 - WS, BS=7 - BS, CON=T, AGI=I, PER=I, INT=Ld - 3, WP=Ld - 3, DEF=T + 4 + 6 - Sv, HP=W)
    if Inv: r['盾DEF'], r['盾HP'] = T + 4 + 10 - Inv, math.ceil(W / 2)
    for k, v in (mods or {}).items(): r[k] = r.get(k, 0) + v
    return r
