// ==UserScript==
// @name         YouTube Caption Reader
// @namespace    http://tampermonkey.net/
// @version      1.2
// @description  精准捕获 YouTube 字幕 (支持新版 XML/JSON 格式)
// @author       You
// @match        https://www.youtube.com/watch*
// @grant        none
// @run-at       document-start
// ==/UserScript==

(function() {
    'use strict';

    // 安全创建元素（绕过 Trusted Types）
    function safeCreateElement(tagName) {
        const el = document.createElement(tagName);
        el.setAttribute('data-secure', 'imt');
        return el;
    }

    // 安全设置文本内容
    function safeSetText(el, text) {
        while (el.firstChild) {
            el.removeChild(el.firstChild);
        }
        el.appendChild(document.createTextNode(text || ''));
    }

    // 创建字幕显示区域
    function createSubtitleDisplay() {
        let display = document.getElementById('yt-subtitle-display');
        if (display) return display;

        display = safeCreateElement('div');
        display.id = 'yt-subtitle-display';
        display.style.cssText = `
            position: fixed;
            bottom: 80px;
            right: 20px;
            width: 450px;
            max-height: 400px;
            background: rgba(25, 25, 25, 0.92);
            color: white;
            padding: 16px;
            border-radius: 12px;
            box-shadow: 0 8px 30px rgba(0, 0, 0, 0.5);
            z-index: 2147483647;
            font-family: 'Segoe UI', system-ui, sans-serif;
            font-size: 14px;
            line-height: 1.6;
            overflow-y: auto;
            border: 1px solid rgba(100, 150, 255, 0.3);
            backdrop-filter: blur(8px);
        `;

        // 标题栏
        const header = safeCreateElement('div');
        header.style.cssText = `
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 12px;
            padding-bottom: 10px;
            border-bottom: 1px solid rgba(100, 150, 255, 0.3);
        `;

        const title = safeCreateElement('strong');
        title.style.color = '#5e97f6';
        title.style.fontSize = '16px';
        safeSetText(title, '📺 YouTube 字幕捕获器');

        const clearBtn = safeCreateElement('button');
        clearBtn.id = 'clear-subtitles';
        clearBtn.style.cssText = `
            background: rgba(220, 50, 50, 0.7);
            border: 1px solid rgba(255, 255, 255, 0.2);
            color: white;
            width: 26px;
            height: 26px;
            border-radius: 50%;
            cursor: pointer;
            font-weight: bold;
            font-size: 18px;
            display: flex;
            align-items: center;
            justify-content: center;
            transition: all 0.2s;
        `;
        clearBtn.textContent = '×';
        clearBtn.addEventListener('mouseover', () => {
            clearBtn.style.background = '#ff4d4d';
        });
        clearBtn.addEventListener('mouseout', () => {
            clearBtn.style.background = 'rgba(220, 50, 50, 0.7)';
        });
        clearBtn.addEventListener('click', () => {
            const contentEl = document.getElementById('subtitle-content');
            if (contentEl) {
                while (contentEl.firstChild) {
                    contentEl.removeChild(contentEl.firstChild);
                }
            }
        });

        header.appendChild(title);
        header.appendChild(clearBtn);

        // 内容区域
        const content = safeCreateElement('div');
        content.id = 'subtitle-content';
        content.style.whiteSpace = 'pre-wrap';
        content.style.color = '#e6e6e6';

        display.appendChild(header);
        display.appendChild(content);
        document.body.appendChild(display);

        // 滚动样式
        const style = document.createElement('style');
        style.textContent = `
            #yt-subtitle-display::-webkit-scrollbar {
                width: 10px;
            }
            #yt-subtitle-display::-webkit-scrollbar-track {
                background: rgba(0, 0, 0, 0.2);
                border-radius: 5px;
            }
            #yt-subtitle-display::-webkit-scrollbar-thumb {
                background: rgba(100, 150, 255, 0.6);
                border-radius: 5px;
                border: 2px solid rgba(25, 25, 25, 0.8);
            }
            #yt-subtitle-display::-webkit-scrollbar-thumb:hover {
                background: rgba(100, 150, 255, 0.8);
            }
        `;
        document.head.appendChild(style);

        return display;
    }

    // 智能解析字幕响应 (支持 XML/JSON)
    function parseSubtitleResponse(text, url) {
        console.log(`[YT Caption] 原始响应 (${text.length} 字符):`, text.substring(0, 500) + '...');

        try {
            // 检测 JSON 格式 (YouTube 新版)
            if (text.trim().startsWith('{') || text.includes('"events":')) {
                console.log('[YT Caption] 检测到 JSON 格式字幕');
                return parseYouTubeJSON(text);
            }

            // 检测 XML 格式 (YouTube 旧版)
            if (text.includes('<timedtext') || text.includes('<transcript>')) {
                console.log('[YT Caption] 检测到 XML 格式字幕');
                return parseYouTubeXML(text);
            }

            // 未知格式处理
            console.warn('[YT Caption] 未知字幕格式，尝试原始显示');
            return `⚠️ 未知格式 (URL: ${url.split('?')[0]})\n\n` + text.substring(0, 1000) + '...';

        } catch (e) {
            console.error('[YT Caption] 解析失败:', e);
            return `❌ 解析错误: ${e.message}\n\n原始内容片段:\n${text.substring(0, 500)}...`;
        }
    }

    // 解析新版 JSON 字幕
    function parseYouTubeJSON(jsonText) {
        try {
            const data = JSON.parse(jsonText);
            const events = data.events || [];

            if (events.length === 0) {
                console.warn('[YT Caption] JSON 无字幕事件');
                return '无可用字幕内容';
            }

            // 提取字幕段落
            const segments = [];
            let currentText = '';
            let startTime = null;

            for (const event of events) {
                // 跳过无片段的事件
                if (!event.segs || event.segs.length === 0) continue;

                // 获取时间戳 (秒)
                const startSec = event.tStartMs / 1000;

                // 合并同一时间段的文本片段
                currentText = event.segs.map(seg => seg.utf8 || '').join('').trim();

                if (currentText) {
                    segments.push({
                        start: startSec,
                        text: currentText
                    });
                }
            }

            // 生成格式化内容
            return segments.map(seg => {
                return `[${formatTime(seg.start)}] ${seg.text}`;
            }).join('\n');
        } catch (e) {
            console.error('[YT Caption] JSON 解析错误:', e);
            throw e;
        }
    }

    // 解析旧版 XML 字幕
    function parseYouTubeXML(xmlText) {
        try {
            // 更健壮的正则 - 匹配多种变体
            const regex = /<text\s+start="([\d.]+)"(?:\s+dur="[\d.]+")?[^>]*>([^<]*)<\/text>/g;
            const entries = [];
            let match;

            while ((match = regex.exec(xmlText)) !== null) {
                const start = match[1];
                let text = match[2].trim();

                // 处理 XML 实体
                text = text.replace(/&amp;/g, '&')
                           .replace(/</g, '<')
                           .replace(/>/g, '>')
                           .replace(/&quot;/g, '"')
                           .replace(/&#39;/g, "'");

                if (text) {
                    entries.push({
                        start: parseFloat(start),
                        text: text
                    });
                }
            }

            if (entries.length === 0) {
                console.warn('[YT Caption] XML 未找到字幕条目');
                return '未解析到字幕内容 (尝试原始显示)\n\n' + xmlText.substring(0, 500) + '...';
            }

            // 按时间排序
            entries.sort((a, b) => a.start - b.start);

            return entries.map(entry => {
                return `[${formatTime(entry.start)}] ${entry.text}`;
            }).join('\n');
        } catch (e) {
            console.error('[YT Caption] XML 解析错误:', e);
            throw e;
        }
    }

    // 格式化时间 (秒 -> HH:MM:SS.mmm)
    function formatTime(seconds) {
        if (typeof seconds !== 'number' || isNaN(seconds)) return '00:00.000';

        const totalMs = seconds * 1000;
        const hours = Math.floor(totalMs / 3600000);
        const minutes = Math.floor((totalMs % 3600000) / 60000);
        const secondsPart = ((totalMs % 60000) / 1000).toFixed(3);

        let timeStr = '';
        if (hours > 0) timeStr += `${String(hours).padStart(2, '0')}:`;
        timeStr += `${String(minutes).padStart(2, '0')}:${secondsPart}`;

        return timeStr;
    }

    // 拦截 XMLHttpRequest
    const originalOpen = XMLHttpRequest.prototype.open;
    const originalSend = XMLHttpRequest.prototype.send;

    XMLHttpRequest.prototype.open = function(method, url) {
        // 精准识别字幕请求
        if (url &&
            (url.includes('/api/timedtext') || url.includes('youtube.com/api/timedtext')) &&
            (url.includes('lang=') || url.includes('tlang='))) {
            this._isSubtitleRequest = true;
            this._url = url;
            console.log(`[YT Caption] 拦截XHR字幕请求:`, url);
        }
        return originalOpen.apply(this, arguments);
    };

    XMLHttpRequest.prototype.send = function(body) {
        if (this._isSubtitleRequest) {
            const xhr = this;
            this.addEventListener('load', function() {
                if (xhr.status === 200 && xhr.responseText) {
                    try {
                        const subtitleContent = parseSubtitleResponse(xhr.responseText, xhr._url);
                        updateSubtitleDisplay(subtitleContent, xhr._url);
                    } catch (e) {
                        console.error('[YT Caption] XHR 处理异常:', e);
                        updateSubtitleDisplay(`XHR错误: ${e.message}`, xhr._url);
                    }
                } else {
                    console.warn(`[YT Caption] XHR 请求失败 (状态: ${xhr.status}):`, xhr._url);
                }
            });
        }
        return originalSend.apply(this, arguments);
    };

    // 拦截 Fetch API
    const originalFetch = window.fetch;
    window.fetch = async function(input, init) {
        const urlStr = typeof input === 'string' ? input : input.url || '';

        // 识别字幕请求
        const isSubtitleRequest = urlStr &&
            urlStr.includes('youtube') &&
            urlStr.includes('/api/timedtext') &&
            (urlStr.includes('lang=') || urlStr.includes('tlang='));

        try {
            const response = await originalFetch(input, init);

            if (isSubtitleRequest && response.ok) {
                const text = await response.clone().text();
                if (text) {
                    console.log(`[YT Caption] 拦截Fetch字幕请求:`, urlStr);
                    const subtitleContent = parseSubtitleResponse(text, urlStr);
                    updateSubtitleDisplay(subtitleContent, urlStr);
                }
            }
            return response;
        } catch (error) {
            console.error('[YT Caption] Fetch 拦截错误:', error);
            return originalFetch(input, init);
        }
    };

    // 更新字幕显示
    function updateSubtitleDisplay(content, url) {
        if (!document.body) {
            setTimeout(() => updateSubtitleDisplay(content, url), 100);
            return;
        }

        const display = createSubtitleDisplay();
        const contentElement = document.getElementById('subtitle-content');
        if (!contentElement) return;

        // 创建新条目
        const entry = safeCreateElement('div');
        entry.style.marginBottom = '15px';
        entry.style.padding = '10px 12px';
        entry.style.borderRadius = '8px';
        entry.style.background = 'rgba(40, 40, 40, 0.6)';
        entry.style.border = '1px solid rgba(100, 150, 255, 0.2)';

        // 标题（带时间）
        const header = safeCreateElement('div');
        header.style.color = '#8ab4f8';
        header.style.fontSize = '13px';
        header.style.marginBottom = '8px';
        header.style.fontFamily = 'monospace';
        safeSetText(header, `🕗 ${new Date().toLocaleTimeString()} | ${new URL(url).pathname}`);
        entry.appendChild(header);

        // 内容
        const contentDiv = safeCreateElement('div');
        contentDiv.style.fontSize = '15px';
        contentDiv.style.lineHeight = '1.7';
        safeSetText(contentDiv, content || '（空内容）');
        entry.appendChild(contentDiv);

        // 添加到内容区
        contentElement.appendChild(entry);

        // 自动滚动
        setTimeout(() => {
            contentElement.scrollTop = contentElement.scrollHeight;
        }, 50);

        // 控制台反馈
        const contentPreview = (content || '').substring(0, 100).replace(/\n/g, ' | ');
        console.log(`[YT Caption] ✅ 捕获字幕 [${content ? content.split('\n').length : 0}行] (预览: "${contentPreview}...")`, url);
    }

    // 初始化
    function init() {
        console.log('[YT Caption Reader] ✅ 脚本已激活，等待字幕请求...');
        console.log('[YT Caption] 📌 使用说明: 点击视频播放器右下角 "CC" 按钮启用字幕');

        // 确保元素创建
        setTimeout(() => {
            createSubtitleDisplay();
            console.log('[YT Caption] 💡 提示: 字幕内容将显示在右下角悬浮窗');
        }, 1000);
    }

    // 处理 Trusted Types (安全覆盖)
    try {
        if (window.trustedTypes && trustedTypes.createPolicy) {
            trustedTypes.createPolicy('imt-policy', {
                createHTML: string => string,
                createScriptURL: string => string,
                createScript: string => string
            });
            console.log('[YT Caption] 🔒 Trusted Types 策略已安全覆盖');
        }
    } catch (e) {
        console.log('[YT Caption] ℹ️ Trusted Types 策略覆盖跳过:', e.message);
    }

    // 启动
    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', init);
    } else {
        init();
    }
})();