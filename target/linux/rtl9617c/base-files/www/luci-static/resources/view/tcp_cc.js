'use strict';
'require view';
'require form';
'require uci';
'require fs';
'require poll';

return view.extend({
  statusEls: null,

  load: function() {
    return Promise.all([
      uci.load('tcp_cc'),
      L.resolveDefault(uci.load('accel_switch'), null),
      L.resolveDefault(fs.trimmed('/proc/sys/net/ipv4/tcp_congestion_control'), 'unknown'),
      L.resolveDefault(fs.trimmed('/proc/sys/net/ipv4/tcp_available_congestion_control'), ''),
      L.resolveDefault(fs.trimmed('/proc/sys/net/core/default_qdisc'), 'unknown')
    ]);
  },

  updateStatusDom: function(curCC, availCC, qdisc) {
    if (!this.statusEls) return;
    var cc = (curCC || 'unknown').trim();
    var av = (availCC || '').trim();
    var qd = (qdisc || 'unknown').trim();
    var hasBbr = /\bbbr\b/.test(av);
    var curEl = this.statusEls.cur;
    curEl.textContent = cc.toUpperCase();
    if (cc === 'bbr') {
      curEl.style.color = '#16a34a';
    } else if (cc === 'cubic') {
      curEl.style.color = '#2563eb';
    } else {
      curEl.style.color = '';
    }
    this.statusEls.avail.textContent = (av || _('未知')) + (hasBbr ? ' (' + _('已支持 BBR') + ')' : ' (' + _('未检测到 tcp_bbr 模块') + ')');
    this.statusEls.qdisc.textContent = qd;
  },

  refreshStatus: function() {
    var self = this;
    return Promise.all([
      L.resolveDefault(fs.trimmed('/proc/sys/net/ipv4/tcp_congestion_control'), 'unknown'),
      L.resolveDefault(fs.trimmed('/proc/sys/net/ipv4/tcp_available_congestion_control'), ''),
      L.resolveDefault(fs.trimmed('/proc/sys/net/core/default_qdisc'), 'unknown')
    ]).then(function(res) {
      self.updateStatusDom(res[0], res[1], res[2]);
    });
  },

  render: function(data) {
    var hasAccelSwitch = !!data[1];
    var curCC = data[2] || 'unknown';
    var availCC = data[3] || '';
    var qdisc = data[4] || 'unknown';
    var hasBbr = /\bbbr\b/.test(availCC);

    var curVal = E('strong', { 'style': 'font-size:1.05em;' }, '');
    var availVal = E('span', {}, '');
    var qdiscVal = E('span', {}, '');
    this.statusEls = { cur: curVal, avail: availVal, qdisc: qdiscVal };
    this.updateStatusDom(curCC, availCC, qdisc);

    var statusSection = E('div', { 'class': 'cbi-section' }, [
      E('h3', {}, _('当前运行状态')),
      E('div', { 'class': 'table' }, [
        E('div', { 'class': 'tr' }, [
          E('div', { 'class': 'td left', 'width': '33%' }, _('当前生效拥塞控制方案')),
          E('div', { 'class': 'td left' }, [ curVal ])
        ]),
        E('div', { 'class': 'tr' }, [
          E('div', { 'class': 'td left', 'width': '33%' }, _('内核可用拥塞控制算法')),
          E('div', { 'class': 'td left' }, [ availVal ])
        ]),
        E('div', { 'class': 'tr' }, [
          E('div', { 'class': 'td left', 'width': '33%' }, _('默认队列调度器 (qdisc)')),
          E('div', { 'class': 'td left' }, [ qdiscVal ])
        ])
      ])
    ]);

    var descr = _('查看当前 Linux 内核实时生效的 TCP 拥塞控制算法，并可在 BBR 与 CUBIC 之间一键即时切换（无需重启，配置自动持久化并兼容 sysupgrade 升级保留）。');
    if (hasAccelSwitch) {
      descr += ' ' + _('已检测到 MTK 互斥加速面板：切换至 BBR 将自动同步关闭 MTK HNAT 以防冲突；切回 CUBIC 时若原为 BBR 模式将同步置为关闭加速。');
    }

    var m = new form.Map('tcp_cc', _('拥塞控制'), descr);
    var s = m.section(form.NamedSection, 'main', 'tcp_cc', _('拥塞控制方案切换'));
    s.anonymous = false;
    s.addremove = false;

    var o = s.option(form.ListValue, 'algorithm', _('目标拥塞控制方案'));
    o.value('bbr', hasBbr ? _('BBR — 弱网 / 跨境高吞吐低延迟推荐') : _('BBR — 当前内核未检测到 tcp_bbr 模块，启用将自动回退 CUBIC'));
    o.value('cubic', _('CUBIC — Linux 默认标准稳定方案'));
    o.default = hasBbr ? 'bbr' : 'cubic';
    o.rmempty = false;

    var self = this;
    poll.add(L.bind(this.refreshStatus, this), 5);
    return m.render().then(function(mapEl) {
      var firstSec = mapEl.querySelector('.cbi-section');
      if (firstSec && firstSec.parentNode) {
        firstSec.parentNode.insertBefore(statusSection, firstSec);
      } else {
        mapEl.appendChild(statusSection);
      }
      return mapEl;
    });
  },

  handleSaveApply: function(ev, mode) {
    var self = this;
    return this.super('handleSaveApply', [ev, mode]).then(function() {
      return L.resolveDefault(fs.exec('/usr/sbin/tcp-cc-apply', []), null);
    }).then(function() {
      return self.refreshStatus();
    });
  }
});
