import { onCLS, onINP, onLCP, onFCP, onTTFB, type Metric } from 'web-vitals';
import { analytics } from './analytics';

type MetricName = 'CLS' | 'INP' | 'LCP' | 'FCP' | 'TTFB';

const reportWebVitals = () => {
  onCLS((metric) => sendToAnalytics('CLS', metric));
  onINP((metric) => sendToAnalytics('INP', metric));
  onLCP((metric) => sendToAnalytics('LCP', metric));
  onFCP((metric) => sendToAnalytics('FCP', metric));
  onTTFB((metric) => sendToAnalytics('TTFB', metric));
};

const sendToAnalytics = (name: MetricName, metric: Metric) => {
  analytics.track('Web Vitals', {
    metric_name: name,
    value: metric.value,
    rating: metric.rating,
    delta: metric.delta,
    id: metric.id,
    navigation_type: metric.navigationType,
  });

  if (import.meta.env.DEV) {
    console.log(`[Web Vitals] ${name}:`, metric.value);
  }
};

export default reportWebVitals;
