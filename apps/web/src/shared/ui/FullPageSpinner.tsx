import { Spin } from 'antd';

export function FullPageSpinner() {
  return (
    <div
      style={{ minHeight: '60vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
    >
      <Spin size="large" />
    </div>
  );
}
